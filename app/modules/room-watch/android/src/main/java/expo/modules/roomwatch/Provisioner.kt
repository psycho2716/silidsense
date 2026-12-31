package expo.modules.roomwatch

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import java.util.UUID

/**
 * Talks to one device in setup mode: finds it by name, connects, then sends
 * encrypted messages and reports the device's answers.
 *
 * Events: ("state", "ready" | "notfound" | "lost" | "failed") and
 * ("code", number, text).
 */
@SuppressLint("MissingPermission") // the app asks before calling; errors are caught
class Provisioner(private val context: Context, private val emit: (Map<String, Any?>) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter
  private var scanCallback: ScanCallback? = null
  private var gatt: BluetoothGatt? = null
  private var writeChar: BluetoothGattCharacteristic? = null
  private var secret = ByteArray(0)
  private var mtu = 23
  private val queue = ArrayDeque<ByteArray>()
  private var writing = false
  private var ready = false
  private var closed = false

  private val timeout = Runnable { if (!ready) finish("notfound") }

  private fun state(value: String) = emit(mapOf("type" to "state", "state" to value))

  private fun finish(value: String) {
    if (closed) return
    close()
    state(value)
  }

  fun connect(deviceName: String, secretKey: ByteArray): Boolean {
    close()
    closed = false
    secret = secretKey
    val scanner = adapter?.takeIf { it.isEnabled }?.bluetoothLeScanner ?: return false
    val callback = object : ScanCallback() {
      override fun onScanResult(callbackType: Int, result: ScanResult) {
        if (result.scanRecord?.deviceName != deviceName) return
        main.post { stopScan(); open(result.device) }
      }
    }
    scanCallback = callback
    scanner.startScan(
      listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(SetupProtocol.SERVICE)).build()),
      ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),
      callback,
    )
    main.postDelayed(timeout, 20_000)
    return true
  }

  private fun stopScan() {
    val callback = scanCallback ?: return
    scanCallback = null
    runCatching { adapter?.bluetoothLeScanner?.stopScan(callback) }
  }

  private fun open(device: BluetoothDevice) {
    if (closed || gatt != null) return
    gatt = device.connectGatt(context, false, callbacks, BluetoothDevice.TRANSPORT_LE)
  }

  private val callbacks = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
      main.post {
        if (g != gatt) return@post
        if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
          if (!g.requestMtu(247)) g.discoverServices()
        } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
          finish(if (ready) "lost" else "failed")
        }
      }
    }

    override fun onMtuChanged(g: BluetoothGatt, value: Int, status: Int) {
      main.post {
        if (status == BluetoothGatt.GATT_SUCCESS) mtu = value
        g.discoverServices()
      }
    }

    override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
      main.post {
        val service = g.getService(UUID.fromString(SetupProtocol.SERVICE))
        writeChar = service?.getCharacteristic(UUID.fromString(SetupProtocol.WRITE))
        val notify = service?.getCharacteristic(UUID.fromString(SetupProtocol.NOTIFY))
        val cccd = notify?.getDescriptor(UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"))
        if (writeChar == null || notify == null || cccd == null || !g.setCharacteristicNotification(notify, true)) {
          finish("failed")
          return@post
        }
        if (Build.VERSION.SDK_INT >= 33) {
          g.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
        } else {
          @Suppress("DEPRECATION")
          run { cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE; g.writeDescriptor(cccd) }
        }
      }
    }

    override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
      main.post {
        if (status != BluetoothGatt.GATT_SUCCESS) return@post finish("failed")
        ready = true
        main.removeCallbacks(timeout)
        state("ready")
      }
    }

    override fun onCharacteristicWrite(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
      main.post {
        writing = false
        if (status != BluetoothGatt.GATT_SUCCESS) finish("lost") else next()
      }
    }

    @Deprecated("Android 12 and older")
    override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic) {
      @Suppress("DEPRECATION")
      if (Build.VERSION.SDK_INT < 33) received(c.value ?: return)
    }

    override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) = received(value)
  }

  private fun received(value: ByteArray) {
    if (value.isEmpty()) return
    val code = value[0].toInt() and 0xFF
    val text = String(value, 1, value.size - 1, Charsets.UTF_8)
    main.post { emit(mapOf("type" to "code", "code" to code, "text" to text)) }
  }

  /** Encrypts and sends one JSON message. False when not connected. */
  fun send(json: String): Boolean {
    if (!ready) return false
    val message = SetupProtocol.seal(secret, json.toByteArray(Charsets.UTF_8))
    queue.addAll(SetupProtocol.frames(message, minOf(mtu - 3, 200)))
    next()
    return true
  }

  private fun next() {
    val g = gatt ?: return
    val c = writeChar ?: return
    if (writing) return
    val frame = queue.removeFirstOrNull() ?: return
    writing = true
    val started = if (Build.VERSION.SDK_INT >= 33) {
      g.writeCharacteristic(c, frame, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == 0
    } else {
      @Suppress("DEPRECATION")
      run { c.value = frame; g.writeCharacteristic(c) }
    }
    if (!started) finish("lost")
  }

  fun close() {
    closed = true
    ready = false
    writing = false
    queue.clear()
    main.removeCallbacks(timeout)
    stopScan()
    runCatching { gatt?.disconnect(); gatt?.close() }
    gatt = null
    writeChar = null
    mtu = 23
  }
}
