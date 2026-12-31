# Pilot test checklist

The targets come from the implementation plan; have your adviser confirm them before data gathering. Record raw data in the CSV files in `templates/` (one row per trial), then fill in the summary tables here.

**Never heat an occupied room to test alerts.** Lower the room's limit in the app, or gently warm the sensor, for example with a hand around it.

## Software checks already done (no hardware)

| Check | How | Result |
| --- | --- | --- |
| Heat index vs NWS for 20 pairs | firmware, app and server unit tests | within 0.1 °C |
| Alert rules, offline buffer, value checks | firmware host tests, database tests | pass |
| Account and permission rules | 126 database tests | pass |
| Readings and class-action functions | Deno unit and end-to-end tests | pass |
| Room selection and phone alert rules | Jest + Kotlin JUnit on shared scenarios | pass |
| App compiles to an APK; screens work against a test database | Gradle build; web preview with Playwright | pass |

## Phase checks (real devices)

### Phase 1: setup
| Check | Date | Result | By |
| --- | --- | --- | --- |
| Development build installs on a real Android phone | | | |
| Phone receives a test push alert | | | |
| Parts and spare set have arrived | | | |
| Teachers' 2.4 GHz Wi-Fi reaches every pilot room | | | |

### Phase 2: device and Bluetooth
| Check | Date | Result | By |
| --- | --- | --- | --- |
| Device runs 24 h without hanging or restarting in a loop | | | |
| Accuracy targets met (table T1) | | | |
| Heat index readable from the back row (table T3) | | | |
| Two phone brands detect the device with the app closed and screen off | | | |

### Phase 3: database, accounts, readings
| Check | Date | Result | By |
| --- | --- | --- | --- |
| Real readings appear in the dashboard | | | |
| A device is added from the app by scanning its screen | | | |
| Reset from the app returns the device to its setup code | | | |
| A pending account cannot open any data | | | |
| 1-hour Wi-Fi cut loses no readings; LCD keeps working | | | |

### Phase 4: app and dashboard
| Check | Date | Result | By |
| --- | --- | --- | --- |
| Touching a device screen shows its QR code, and one phone pairs with two devices | | | |
| Pairings survive an app restart | | | |
| Walking between the rooms switches the current room without a new scan | | | |
| Dashboard shows both rooms live and matches their LCDs | | | |

### Phase 5: alerts and cancellation
| Check | Date | Result | By |
| --- | --- | --- | --- |
| Passing a test limit notifies the paired teacher in that room once, with the app closed | | | |
| … and the admin once | | | |
| A paired teacher in the other room gets nothing | | | |
| An unpaired phone gets nothing | | | |
| Cancelling the class updates the LCD and the dashboard | | | |

## Evaluation targets (summary)

| ID | What to prove | Test | Target | Result | Met? |
| --- | --- | --- | --- | --- | --- |
| T1 | Sensor accuracy | 30 paired readings per device vs calibrated thermo-hygrometer (`01_sensor_accuracy.csv`) | mean diff ≤ 0.5 °C and ≤ 3 RH points | | |
| T2 | Heat index accuracy | 20 pairs vs NWS formula by hand (`02_heat_index_accuracy.csv`) | within 0.1 °C | | |
| T3 | LCD readability | front/middle/back students (`03_lcd_readability.csv`) | ≥ 90 % read both | | |
| T4 | QR pairing | 20 trials + invalid code (`04_qr_pairing.csv`) | ≥ 19 within 10 s; invalid refused | | |
| T5 | Current-room detection | 30 walks (`05_room_detection.csv`) | correct within 1 min in ≥ 27 | | |
| T6 | Right teacher alerted | 20 alerts (`06_right_teacher.csv`) | only the right teacher in ≥ 18 | | |
| T7 | Alert speed | 20 trials (`07_alert_speed.csv`) | ≤ 90 s in ≥ 19 | | |
| T8 | Correct alerts | scenarios (`12_alert_rules.csv`) | every rule as written | | |
| T9 | Reliability | two-week pilot (`10_reliability.csv`) | ≥ 95 % of expected readings | | |
| T10 | Usability | survey (`evaluation-template.md`) | set with adviser | | |
| T11 | Account verification | `11_account_verification.csv` | every attempt refused | | |
| T12 | Admin alerts | 20 alerts, admin off campus (`08_admin_alerts.csv`) | within 90 s, right room, in ≥ 19 | | |
| T13 | Dashboard accuracy | 20 comparisons + one unplugged device (`09_dashboard_accuracy.csv`) | match within one update; Offline after 5 min | | |

**Expected readings** for T9: during monitoring hours a device sends one reading every 30 s, which is 2 per minute (1,440 for a 12-hour day). To count what was received, run this in the SQL editor:

```sql
select r.name, (x.recorded_at at time zone 'Asia/Manila')::date as day, count(*) as received
from readings x join rooms r on r.id = x.room_id
where extract(isodow from x.recorded_at at time zone 'Asia/Manila') between 1 and 5
  and (x.recorded_at at time zone 'Asia/Manila')::time between r.monitor_start and r.monitor_end
group by 1, 2 order by 1, 2;
```
