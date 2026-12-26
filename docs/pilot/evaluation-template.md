# Evaluation and data-gathering template

Use the instrument your school requires. If none is prescribed, the questions below follow a 5-point agreement scale (1 = strongly disagree … 5 = strongly agree). Agree the final questions and the target with your adviser before the pilot.

**Consent and privacy (RA 10173):** explain the purpose, keep responses anonymous (record only the respondent group), store forms securely and delete them after the study. Students answer only about the LCD; collect no names or other student data.

## Respondent information

| Field | Value |
| --- | --- |
| Group | ☐ Teacher ☐ Admin ☐ Student |
| Room(s) used | |
| Days using SilidSense | |
| Phone brand (teachers/admin) | |

## A. Classroom screen (all respondents)

| # | Statement | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | I can read the heat index on the screen from my seat. | | | | | |
| A2 | The colour helps me understand how hot the room is. | | | | | |
| A3 | I notice when the screen shows HEAT ALERT. | | | | | |
| A4 | The tip on the screen tells me what to do. | | | | | |
| A5 | I would like this screen to stay in our classroom. | | | | | |

## B. Teacher app (teachers)

| # | Statement | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Requesting an account and pairing rooms was easy. | | | | | |
| B2 | The app knew which room I was in. | | | | | |
| B3 | I received heat alerts when my room was too hot. | | | | | |
| B4 | I was **not** disturbed by alerts for other rooms. | | | | | |
| B5 | Responding to an alert (acknowledge, note, cancel) was easy. | | | | | |
| B6 | The alerts helped me decide what to do for my class. | | | | | |
| B7 | The app did not drain my phone's battery noticeably. | | | | | |

## C. Admin dashboard (admin)

| # | Statement | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | The dashboard shows the condition of every room at a glance. | | | | | |
| C2 | I received alerts for every room wherever I was. | | | | | |
| C3 | Approving or rejecting accounts was easy. | | | | | |
| C4 | The alert log shows how teachers responded. | | | | | |

## D. Open questions

1. What did you like most?
2. What was confusing or did not work?
3. What should be changed before using it in more rooms?

## Summary sheet (fill after the pilot)

| Group | Respondents | Mean A | Mean B | Mean C | Target | Met? |
| --- | --- | --- | --- | --- | --- | --- |
| Students | | | – | – | | |
| Teachers | | | | – | | |
| Admin | | | – | | | |

| Pilot fact | Value |
| --- | --- |
| Pilot rooms | |
| Pilot dates | |
| Alerts opened | |
| Alerts acknowledged (and median time to respond) | |
| Classes cancelled | |
| Readings received / expected (%) | |
| Issues found and fixes made | |

Useful queries (SQL editor):

```sql
-- alerts in the pilot period, with response time
select r.name, a.opened_at at time zone 'Asia/Manila' as opened, a.peak_heat_index_c,
       a.acknowledged_at - a.opened_at as time_to_respond, a.class_cancelled_at is not null as cancelled
from alerts a join rooms r on r.id = a.room_id
where a.alert_number > 0 and a.opened_at between '2027-01-11' and '2027-01-23'
order by a.opened_at;
```
