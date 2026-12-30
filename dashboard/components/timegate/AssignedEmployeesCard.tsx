'use client'

import EmployeeTableCell from '@/components/timegate/EmployeeTableCell'
import EmptyState from '@/components/ui/EmptyState'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { listEmployees } from '@/lib/timegate/employees'
import type { Employee } from '@/lib/timegate/types'
import Link from 'next/link'
import { useEffect, useState } from 'react'

const SHOWN = 10

type AssignedEmployeesCardProps = {
  /** Champ de l'employé qui le rattache à cette fiche. */
  field: 'departmentId' | 'designationId' | 'employmentTypeId' | 'branchId'
  id: string
  emptyText: string
}

/** Employés actifs rattachés à un département, un poste, un type de contrat ou un site. */
export default function AssignedEmployeesCard({ field, id, emptyText }: AssignedEmployeesCardProps) {
  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let stale = false
    setEmployees(null)
    setFailed(false)
    fetchAllPages(listEmployees, { isActive: true, ...(field === 'branchId' ? { branchId: id } : {}) })
      .then((res) => {
        if (!stale) setEmployees(res.data.filter((employee) => employee[field] === id))
      })
      .catch(() => {
        if (!stale) setFailed(true)
      })
    return () => {
      stale = true
    }
  }, [field, id])

  const shown = showAll ? employees : employees?.slice(0, SHOWN)

  return (
    <section className="tg-card mb-4 overflow-hidden">
      <h2 className="border-b border-slate-200/80 px-4 py-3 text-sm font-semibold text-slate-800 md:px-5 dark:border-border-dark dark:text-slate-100">
        Employés actifs
        {employees ? (
          <span className="ms-1.5 font-normal text-slate-500 dark:text-slate-400">{employees.length}</span>
        ) : null}
      </h2>
      {failed ? (
        <p className="px-4 py-4 text-sm text-slate-500 md:px-5 dark:text-slate-400">
          La liste des employés n’a pas pu être chargée.
        </p>
      ) : !employees || !shown ? (
        <div className="space-y-4 p-4 md:px-5" role="status" aria-label="Chargement des employés">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <SkeletonBlock className="size-9 rounded-full!" />
              <SkeletonBlock className="h-3 w-40" />
            </div>
          ))}
        </div>
      ) : employees.length === 0 ? (
        <EmptyState icon="fa-solid fa-users" title="Aucun employé">
          {emptyText}
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-slate-200/80 dark:divide-border-dark">
            {shown.map((employee) => {
              const detail = [
                field === 'designationId' ? employee.department : employee.designation,
                field === 'branchId' ? employee.department : employee.branch?.name,
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <li key={employee.id}>
                  <Link
                    href={`/employees/${employee.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50 focus:outline-none focus-visible:bg-primary/5 md:px-5 dark:hover:bg-white/5"
                  >
                    <EmployeeTableCell employee={employee} />
                    <span className="truncate text-slate-500 max-sm:ps-12 dark:text-slate-400">{detail}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          {employees.length > SHOWN && !showAll ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full border-t border-slate-200/80 px-4 py-3 text-sm font-semibold text-primary hover:bg-primary/5 dark:border-border-dark dark:text-accent"
            >
              Afficher les {employees.length} employés
            </button>
          ) : null}
        </>
      )}
    </section>
  )
}
