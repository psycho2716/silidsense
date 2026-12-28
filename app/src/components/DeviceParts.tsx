import { Text, View } from 'react-native';

import { keyGroups } from '@/lib/devices';
import { pairingQrContent } from '@/lib/qr';
import { QrCode } from './QrCode';
import { colors, radius, space } from './theme';
import { Button, Card, Muted } from './ui';

const mono = { fontFamily: 'monospace', fontVariant: ['tabular-nums' as const] };

/** The device key, shown once. Long-press the key to copy it. */
export function DeviceKeyCard({ deviceKey, onDone }: { deviceKey: string; onDone: () => void }) {
  return (
    <Card style={{ borderColor: colors.primary, borderWidth: 2 }}>
      <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>Device key: shown only now</Text>
      <Muted>
        Enter it on the device’s setup page (hotspot shown on its screen, then 192.168.4.1). On this phone you can
        long-press the key, copy it, join the device’s hotspot and paste it. Nobody can show this key again; if it is lost,
        make a new one.
      </Muted>
      <Text selectable testID="device-key" style={[mono, { fontSize: 15, color: colors.ink, backgroundColor: colors.bg, padding: space(3), borderRadius: radius }]}>
        {deviceKey}
      </Text>
      <Muted>To type it by hand, in groups of 8:</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {keyGroups(deviceKey).map((g, i) => (
          <Text key={i} style={[mono, { fontSize: 15, color: colors.ink, width: '46%' }]}>{i + 1}. {g}</Text>
        ))}
      </View>
      <Muted>If you wrote it on paper, destroy the paper once the device shows “Wi-Fi OK”.</Muted>
      <Button title="I have entered or written down the key" onPress={onDone} />
    </Card>
  );
}

/** The room's QR sticker, as printed (screenshot it to print from the phone). */
export function StickerView({ room, code }: { room: string; code: string }) {
  return (
    <View testID="sticker" style={{ alignSelf: 'center', backgroundColor: '#fff', padding: space(4), borderRadius: radius, borderWidth: 1, borderColor: colors.line, alignItems: 'center', gap: space(1) }}>
      <QrCode value={pairingQrContent(code)} size={220} />
      <Text style={{ fontSize: 24, fontWeight: '800', color: '#000' }}>{room}</Text>
      <Text style={{ fontSize: 13, color: '#000' }}>SilidSense · teachers: scan to pair</Text>
      <Text selectable style={[mono, { fontSize: 13, color: colors.muted }]}>{code}</Text>
    </View>
  );
}
