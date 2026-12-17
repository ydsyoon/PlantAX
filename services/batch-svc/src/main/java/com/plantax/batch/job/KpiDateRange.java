package com.plantax.batch.job;

import com.plantax.common.web.ApiException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;

public final class KpiDateRange {

    public static final int MAX_DAYS = 366;

    private KpiDateRange() {
    }

    public static List<LocalDate> resolve(String date, String days, LocalDate today) {
        LocalDate end;
        try {
            end = date == null || date.isBlank() ? today.minusDays(1) : LocalDate.parse(date.trim());
        } catch (DateTimeParseException invalid) {
            throw ApiException.badRequest("INVALID_DATE", "date must be ISO yyyy-MM-dd: " + date);
        }
        int count;
        try {
            count = days == null || days.isBlank() ? 1 : Integer.parseInt(days.trim());
        } catch (NumberFormatException invalid) {
            throw ApiException.badRequest("INVALID_DAYS", "days must be an integer: " + days);
        }
        if (count < 1 || count > MAX_DAYS) {
            throw ApiException.badRequest("INVALID_DAYS", "days must be between 1 and " + MAX_DAYS);
        }
        if (end.isAfter(today)) {
            throw ApiException.badRequest("INVALID_DATE", "date must not be in the future: " + end);
        }
        List<LocalDate> dates = new ArrayList<>(count);
        for (int i = count - 1; i >= 0; i--) {
            dates.add(end.minusDays(i));
        }
        return dates;
    }
}
