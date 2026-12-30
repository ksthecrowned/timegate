"use client";

import { attendanceSourceLabel, attendanceTypeLabel } from "@/lib/timegate/attendance-labels";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { employeeTableColumn } from "@/components/timegate/employee-table-column";
import { ApiErrorBanner } from "@/components/timegate/ui";
import ActionButtons from "@/components/ui/ActionButtons";
import DataTable, { Column } from "@/components/ui/DataTable";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";
import { STATUS_OPTIONS } from "@/constants";
import { HttpError } from "@/lib/http";
import { formatApiDateTime } from "@/lib/date-utils";
import { findOption } from "@/lib/select-options";
import { listAttendanceEvents } from "@/lib/timegate/attendance";
import type { AttendanceEvent } from "@/lib/timegate/types";
import { useCallback, useEffect, useState } from "react";

const columns: Column<AttendanceEvent>[] = [
  employeeTableColumn<AttendanceEvent>(),
  {
    key: "type",
    label: "Type",
    filterable: true,
    filterPlaceholder: "type",
    render: (v) =>
      attendanceTypeLabel(v as string),
  },
  {
    key: "status",
    label: "Statut",
    filterable: true,
    filterPlaceholder: "statut",
    render: (v) => (
      <StatusBadge
        status={findOption(STATUS_OPTIONS, v as string)?.label || ""}
      />
    ),
  },
  {
    key: "source",
    label: "Source",
    filterable: true,
    filterPlaceholder: "source",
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
  const [data, setData] = useState<AttendanceEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchAllPages(listAttendanceEvents, {});
      setData(res.data);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof HttpError ? err.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div data-tour="attendance-events">
      <PageHeader
        breadcrumbs={[
          { label: "Présence" },
          { label: "Événements de pointage" }
      ]}
      />

      <ApiErrorBanner message={error} />

      <DataTable
        availableTotal={total}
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
