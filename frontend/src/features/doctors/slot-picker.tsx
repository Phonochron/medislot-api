import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { request, queryString } from '../../api/client';
import type { Schedule } from '../../api/types';
import { dateLabel, timeLabel, todayWib } from '../../lib/date';
import { Empty, Loading, Pagination, QueryError } from '../../components/ui';
import { groupSchedulesByDay, scheduleDayRange } from './schedule-groups';

export function SlotPicker({
  doctorId,
  selected,
  onSelect,
}: {
  doctorId: string;
  selected: Schedule | null;
  onSelect: (slot: Schedule | null) => void;
}) {
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const dateId = useId();
  const range = scheduleDayRange(date);
  const slots = useQuery({
    queryKey: ['schedules', doctorId, date, page],
    queryFn: ({ signal }) =>
      request<Schedule[]>(
        `/doctors/${doctorId}/schedules${queryString({ ...range, page, limit: 20 })}`,
        { signal },
      ),
    staleTime: 0,
  });
  return (
    <div className="slot-picker">
      <div className="date-filter">
        <label htmlFor={dateId}>Filter tanggal konsultasi</label>
        <span className="field-hint" id={`${dateId}-hint`}>
          Kosongkan untuk melihat semua tanggal · WIB
        </span>
        <input
          id={dateId}
          aria-describedby={`${dateId}-hint`}
          type="date"
          min={todayWib()}
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setPage(1);
            onSelect(null);
          }}
        />
        {date && (
          <button
            type="button"
            className="text-button date-reset"
            onClick={() => {
              setDate('');
              setPage(1);
              onSelect(null);
            }}
          >
            Lihat semua tanggal
          </button>
        )}
      </div>
      {slots.isPending ? (
        <Loading label="Memuat jadwal…" />
      ) : slots.isError ? (
        <QueryError error={slots.error} retry={() => void slots.refetch()} />
      ) : slots.data.data.length === 0 ? (
        <Empty title="Belum ada jadwal tersedia">
          Coba tanggal lain atau kembali ke pencarian dokter.
        </Empty>
      ) : (
        <div className="schedule-days">
          {groupSchedulesByDay(slots.data.data).map((group) => (
            <fieldset className="slot-fieldset schedule-day" key={group.day}>
              <legend>{dateLabel(group.slots[0]!.startTime)}</legend>
              <div className="slots">
                {group.slots.map((slot) => (
                  <label
                    className={`slot-option ${selected?.id === slot.id ? 'selected' : ''}`}
                    key={slot.id}
                  >
                    <input
                      type="radio"
                      name="schedule"
                      value={slot.id}
                      checked={selected?.id === slot.id}
                      onChange={() => onSelect(slot)}
                    />
                    <span>
                      <strong>
                        {timeLabel(slot.startTime)}–{timeLabel(slot.endTime)}{' '}
                        WIB
                      </strong>
                      <small>
                        {selected?.id === slot.id
                          ? 'Waktu dipilih'
                          : 'Tersedia'}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {selected && (
        <p className="selection-note" role="status">
          Pilihan Anda: {dateLabel(selected.startTime)} ·{' '}
          {timeLabel(selected.startTime)}–{timeLabel(selected.endTime)} WIB
        </p>
      )}
      <Pagination
        meta={slots.data?.meta}
        page={page}
        onPage={(value) => {
          setPage(value);
          onSelect(null);
        }}
      />
    </div>
  );
}
