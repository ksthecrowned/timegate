"use client";

import {
  attendanceSourceLabel,
  attendanceSourceOptions,
  attendanceTypeLabel,
  attendanceTypeOptions,
} from "@/lib/timegate/attendance-labels";
import { useServerPaginatedList } from "@/lib/hooks/useServerPaginatedList";
import { employeeTableColumn } from "@/components/timegate/employee-table-column";
import { ApiErrorBanner } from "@/components/timegate/ui";
import ActionButtons from "@/components/ui/ActionButtons";
import DataTable, { Column } from "@/components/ui/DataTable";
import { SelectSearch } from "@/components/ui/FormField";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";
import { STATUS_OPTIONS } from "@/constants";
import { formatApiDateTime } from "@/lib/date-utils";
import { findOption } from "@/lib/select-options";
import { listAttendanceEvents } from "@/lib/timegate/attendance";
import type { AttendanceEvent } from "@/lib/timegate/types";
import { useMemo, useState } from "react";

const EVENT_STATUS_OPTIONS = STATUS_OPTIONS.filter((o) =>
  ["ACCEPTED", "REJECTED", "REVIEW_REQUIRED"].includes(o.value),
);

const columns: Column<AttendanceEvent>[] = [
  employeeTableColumn<AttendanceEvent>(),
  {
    key: "type",
    label: "Type",
    render: (v) =>
      attendanceTypeLabel(v as string),
  },
  {
    key: "status",
    label: "Statut",
    render: (v) => (
      <StatusBadge
        status={findOption(STATUS_OPTIONS, v as string)?.label || ""}
      />
    ),
  },
  {
    key: "source",
    label: "Source",
    render: (v) =>
      attendanceSourceLabel(v as string),
  },
  {
    key: "kiosk",
    label: "Borne",
    render: (_, row) => row.kiosk?.name ?? "—",
  },
  {
    key: "occurredAt",
    label: "Date et heure",
    sortable: true,
    render: (_, row) => formatApiDateTime(row.occurredAt, row.timeZone),
  },
  {
    key: "confidence",
    label: "Confiance",
    render: (v) => (v != null ? `${Math.round(Number(v) * 100)} %` : "—"),
  },
];

export default function AttendanceEventsPage() {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const { data, loading, error, serverPagination } = useServerPaginatedList(
    listAttendanceEvents,
    useMemo(
      () => ({
        ...(type ? { type } : {}),
        ...(status ? { status } : {}),
        ...(source ? { source } : {}),
      }),
      [type, status, source],
    ),
  );

  return (
    <div data-tour="attendance-events">
      <PageHeader
        breadcrumbs={[
          { label: "Présence" },
          { label: "Événements de pointage" }
      ]}
      />

      <ApiErrorBanner message={error} />

      <div className="mb-4 flex flex-wrap gap-3">
        {[
          { id: "type", label: "Type", options: attendanceTypeOptions, value: type, set: setType },
          { id: "status", label: "Statut", options: EVENT_STATUS_OPTIONS, value: status, set: setStatus },
          { id: "source", label: "Source", options: attendanceSourceOptions, value: source, set: setSource },
        ].map((filter) => (
          <div key={filter.id} className="min-w-40 flex-1 sm:max-w-56">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              {filter.label}
            </label>
            <SelectSearch
              instanceId={`attendance-events-${filter.id}`}
              variant="toolbar"
              options={filter.options}
              value={findOption(filter.options, filter.value)}
              onChange={(opt) => filter.set(opt?.value ?? "")}
              placeholder="Tous"
              isClearable={Boolean(filter.value)}
            />
          </div>
        ))}
      </div>

      <DataTable
        serverPagination={serverPagination}
        searchPlaceholder="Employé, borne ou site"
        loading={loading}
        data={data}
        columns={columns}
        entityLabel="pointages"
        tableId="hs-attendance-events-table"
        emptyMessage="Aucun pointage."
        actions={(row) => (
          <ActionButtons viewHref={`/attendance/events/${row.id}`} />
        )}
      />
    </div>
  );
}
