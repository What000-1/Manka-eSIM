package app.manka.esim;
import java.time.LocalDate;
import java.time.ZonedDateTime;
public final class ScheduleTest {
    private static long bj(String dateTime) {
        return java.time.LocalDateTime.parse(dateTime).atZone(Schedule.ZONE).toInstant().toEpochMilli();
    }
    private static void testRates() {
        long hour = 3600000L, now = bj("2024-01-31T22:30");
        for (String invalid : new String[] {"manual", "", "0h", "24h", "1.5h", "1", "-6h", "Month"}) {
            assert Schedule.nextRates(invalid, now, 0, now) == Long.MAX_VALUE;
        }
        assert Schedule.nextRates("daily", 0, 0, now) == 0;
        assert Schedule.nextRates("monthly", now + hour, 0, now) == 0;
        for (int i=1; i<24; i++) assert Schedule.nextRates(i+"h", now, 0, now) == now + i*hour;
        assert Schedule.nextRates("daily", now, 0, now) == bj("2024-02-01T09:00");
        assert Schedule.nextRates("monthly", now, 0, now) == bj("2024-02-01T09:00");
        long first = bj("2024-02-01T09:00");
        assert Schedule.nextRates("monthly", first-1, 0, first) == first;
        assert Schedule.nextRates("daily", first-1, 0, first) == first;
        assert Schedule.nextRates("monthly", first, 0, first) == bj("2024-03-01T09:00");
        assert Schedule.nextRates("daily", first, 0, first) == first + 24*hour;
        long december = bj("2026-12-31T23:59");
        assert Schedule.nextRates("monthly", december, 0, december) == bj("2027-01-01T09:00");
        assert Schedule.nextRates("monthly", now, first, first) == first + hour;
        assert Schedule.nextRates("manual", now, first, first) == Long.MAX_VALUE;
        assert Schedule.nextRates("6h", 0, first, first) == first + hour;
    }
    public static void main(String[] args) {
        testRates();
        assert Schedule.lowBalance("0 USD","USD",0.1);
        assert Schedule.lowBalance("Usd 0.19","USD",0.1);
        assert Schedule.lowBalance("0.1","EUR",0.1);
        assert Schedule.lowBalance("1 RMB","CNY",1);
        assert Schedule.lowBalance("0.75","POINTS",0.5);
        assert !Schedule.lowBalance("1","积分",0.5);
        assert !Schedule.lowBalance("0.20 USD","USD",0.1);
        assert !Schedule.lowBalance("0.19 HKD","USD",0.1);
        assert !Schedule.lowBalance("USD 0 USD","USD",0.1);
        assert !Schedule.lowBalance("unknown","HKD",2);
        assert !Schedule.lowBalance("0","USD",0);
        LocalDate end = LocalDate.parse("2024-01-31");
        assert Schedule.advance(end,1,"month").toString().equals("2024-02-29");
        assert Schedule.advance(end,1,"quarter").toString().equals("2024-04-30");
        assert Schedule.advance(LocalDate.parse("2024-02-29"),1,"year").toString().equals("2025-02-28");
        assert Schedule.advance(end, 1,"day").toString().equals("2024-02-01");
        for (int day=-24;day<20;day++) {
            boolean expected = (day == -21 || day == -14 || day == -7 || day == 0 || day == 1 || day == 3 || day == 7 || day == 15);
            assert Schedule.needsAlert(day,15,false) == expected;
            assert Schedule.needsAlert(day,15,true) == (day < 1 ? day % 7 == 0 : day <= 15);
            assert Schedule.needsAlert(day,0,true) == (day<=0 && day % 7 == 0);
        }
        ZonedDateTime clock = end.atTime(10,0).atZone(Schedule.ZONE);
        assert Schedule.nextAlarm(clock.minusSeconds(1)) == clock.toInstant().toEpochMilli();
        assert Schedule.nextAlarm(clock) == clock.plusDays(1).toInstant().toEpochMilli();
        System.out.println("OK Android rate updates, calendar and reminder intervals");
    }
}
