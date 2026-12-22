import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui/button";
import { CardMoreMenu, ResponsiveDataTable } from "../components/ui/responsive-table";
import { UsDateField } from "../components/us-date-field";
import { localDateForTimeZone } from "../lib/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  DetailList,
  Empty,
  Field,
  FilterToolbar,
  Header,
  Modal,
  ModalCancelButton,
  Pagination,
  Row,
  Status,
  date,
  dateTime,
  formatCount,
  formatHoursMins,
  human,
  initials,
  roleFor,
  useDataViewState,
  useDebouncedValue,
} from "../lib/workspace-ui.jsx";

function Departments({ data, refresh, notify }) {
  const defaults = { query: "", status: "all", sort: "name", page: "1", pageSize: "10" };
  const [view, setView] = useDataViewState("departments", defaults);
  const query = view.query;
  const status = view.status;
  const sort = view.sort;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 10;
  const [modal, setModal] = useState(null);
  const [selectedDepartment, setSelectedDepartment] = useState(null);
  const [form, setForm] = useState({ name: "", code: "", status: "active" });

  const employeesByDepartment = (id) =>
    data.employees.filter((item) => item.department_id === id);
  const jobsByDepartment = (id) =>
    data["job-profiles"].filter((item) => item.department_id === id);

  const rows = useMemo(
    () =>
      data.departments
        .filter(
          (item) =>
            (status === "all" || item.status === status) &&
            `${item.name} ${item.code}`.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .sort((left, right) => {
          const leftValue = String(left[sort] || left.name).toLowerCase();
          const rightValue = String(right[sort] || right.name).toLowerCase();
          return leftValue.localeCompare(rightValue);
        }),
    [data.departments, status, query, sort],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);

  const activeCount = useMemo(
    () => data.departments.filter((item) => item.status === "active").length,
    [data.departments],
  );
  const assignedEmployeesCount = useMemo(
    () => data.employees.filter((item) => Boolean(item.department_id)).length,
    [data.employees],
  );

  const hasFilters = Boolean(query.trim()) || status !== "all" || sort !== "name";
  const clearFilters = () => setView({ ...defaults });

  const submit = async (event) => {
    event.preventDefault();
    try {
      if (modal === "create") await api.create("departments", form);
      else await api.update("departments", modal.department_id, { ...modal, ...form });
      notify(modal === "create" ? "Department created." : "Department updated.");
      setModal(null);
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const toggle = async (item) => {
    const employeeCount = employeesByDepartment(item.department_id).length;
    const jobCount = jobsByDepartment(item.department_id).length;
    const next = item.status === "active" ? "inactive" : "active";
    if (
      !window.confirm(
        `${next === "inactive" ? "Deactivate" : "Activate"} ${item.name}? ${employeeCount} employees and ${jobCount} jobs reference this department.`,
      )
    )
      return;
    try {
      await api.update("departments", item.department_id, { ...item, status: next });
      notify(`Department ${next}.`);
      setSelectedDepartment((current) =>
        current?.department_id === item.department_id ? { ...item, status: next } : current,
      );
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Departments"
        detail="Maintain tenant departments while preserving historical assignments."
        action={
          <Button
            className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
            onClick={() => {
              setForm({ name: "", code: "", status: "active" });
              setModal("create");
            }}
          >
            Add department
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {data.departments.length}{" "}
        {data.departments.length === 1 ? "department" : "departments"} · {activeCount} active ·{" "}
        {assignedEmployeesCount} assigned{" "}
        {assignedEmployeesCount === 1 ? "employee" : "employees"}
      </p>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search departments"
            value={query}
            onChange={(event) => setView({ query: event.target.value, page: "1" })}
            placeholder="Search department name or code…"
            className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end sm:gap-3">
          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center sm:gap-3">
            <select
              aria-label="Department status filter"
              value={status}
              onChange={(event) => setView({ status: event.target.value, page: "1" })}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-40 sm:text-sm"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              aria-label="Sort departments"
              value={sort}
              onChange={(event) => setView({ sort: event.target.value, page: "1" })}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-40 sm:text-sm"
            >
              <option value="name">Sort: Name</option>
              <option value="code">Sort: Code</option>
              <option value="status">Sort: Status</option>
            </select>
          </div>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs sm:h-10 sm:px-3 sm:text-sm"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {visible.length ? (
        <>
          <div
            role="region"
            aria-label="Departments summary list"
            className="overflow-hidden border-t border-[#262626] md:hidden"
          >
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="w-[56%] py-2.5 pr-2 font-semibold">
                    Department
                  </th>
                  <th scope="col" className="w-[44%] py-2.5 pl-2 text-right font-semibold">
                    Workforce & status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F1F]">
                {visible.map((item) => {
                  const employeeCount = employeesByDepartment(item.department_id).length;
                  const jobCount = jobsByDepartment(item.department_id).length;
                  return (
                    <tr
                      key={item.department_id}
                      onClick={() => setSelectedDepartment(item)}
                      className="cursor-pointer transition-colors active:bg-white/[0.04]"
                    >
                      <td className="py-3.5 pr-2 align-middle">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedDepartment(item);
                          }}
                          className="block w-full min-w-0 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span className="block truncate text-sm font-semibold text-white">
                            {item.name}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-xs uppercase tracking-wide text-[#A3A3A3]">
                            {item.code}
                          </span>
                        </button>
                      </td>
                      <td className="py-3.5 pl-2 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="text-right">
                            <p className="text-xs font-medium tabular-nums text-[#E5E5E5]">
                              {employeeCount} {employeeCount === 1 ? "emp" : "emps"} · {jobCount}{" "}
                              {jobCount === 1 ? "job" : "jobs"}
                            </p>
                            <div className="mt-0.5 flex justify-end whitespace-nowrap">
                              <Status value={item.status} minimal />
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              cardlessOnMobile
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={rows.length}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Departments list"
            className="hidden overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Department
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Code
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                      Employees
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                      Jobs
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {visible.map((item) => (
                    <tr
                      key={item.department_id}
                      className="transition-colors hover:bg-[#171717]"
                    >
                      <td className="px-5 py-4 font-semibold text-white">{item.name}</td>
                      <td className="px-5 py-4 font-mono text-xs uppercase tracking-wide text-[#D4D4D4]">
                        {item.code}
                      </td>
                      <td className="px-5 py-4 text-right tabular-nums text-[#E5E5E5]">
                        {employeesByDepartment(item.department_id).length}
                      </td>
                      <td className="px-5 py-4 text-right tabular-nums text-[#E5E5E5]">
                        {jobsByDepartment(item.department_id).length}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <Status value={item.status} />
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setForm({ name: item.name, code: item.code, status: item.status });
                              setModal(item);
                            }}
                          >
                            Edit
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                            {item.status === "active" ? "Deactivate" : "Activate"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={rows.length}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          </div>
        </>
      ) : (
        <Empty title="No departments match" detail="Clear the filters or add a department." />
      )}

      {selectedDepartment ? (
        <Modal
          title={selectedDepartment.name}
          subtitle={selectedDepartment.code}
          close={() => setSelectedDepartment(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#A3A3A3]">Status</span>
              <Status value={selectedDepartment.status} minimal />
            </div>

            <DetailList
              items={[
                { label: "Code", value: selectedDepartment.code, mono: true },
                {
                  label: "Assigned employees",
                  value: employeesByDepartment(selectedDepartment.department_id).length,
                  numeric: true,
                },
                {
                  label: "Job profiles",
                  value: jobsByDepartment(selectedDepartment.department_id).length,
                  numeric: true,
                },
              ]}
            />

            <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
              <Button
                type="button"
                variant="secondary"
                className="h-10 w-full"
                onClick={() => {
                  const target = selectedDepartment;
                  setSelectedDepartment(null);
                  setForm({ name: target.name, code: target.code, status: target.status });
                  setModal(target);
                }}
              >
                Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full"
                onClick={() => toggle(selectedDepartment)}
              >
                {selectedDepartment.status === "active" ? "Deactivate" : "Activate"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {modal ? (
        <Modal
          title={modal === "create" ? "Add department" : "Edit department"}
          close={() => setModal(null)}
          maxWidth="max-w-lg"
        >
          <form className="space-y-5" onSubmit={submit}>
            <p className="text-sm leading-relaxed text-[#A3A3A3]">
              Departments group job profiles and employee reporting records across your organization.
            </p>
            <div className="space-y-5">
              <Field
                label="Department name"
                placeholder="e.g. People Experience"
                value={form.name}
                required
                autoFocus
                onChange={(value) => setForm({ ...form, name: value })}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Code"
                  placeholder="e.g. PEOPLE"
                  value={form.code}
                  required
                  onChange={(value) => setForm({ ...form, code: value.toUpperCase() })}
                />
                <label className="block text-sm font-semibold text-white">
                  Status
                  <select
                    aria-label="Department status"
                    value={form.status}
                    onChange={(event) => setForm({ ...form, status: event.target.value })}
                    className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton onClick={() => setModal(null)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit">Save department</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function Directory({ data, refresh, notify, user, onUserChange }) {
  const viewDefaults = {
    query: "",
    status: "all",
    department: "all",
    job: "all",
    location: "all",
    sort: "name",
    page: "1",
    pageSize: "10",
  };
  const [view, setView] = useDataViewState("directory", viewDefaults);
  const query = view.query;
  const status = view.status;
  const department = view.department;
  const job = view.job;
  const location = view.location;
  const sort = view.sort;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 10;
  const [modal, setModal] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const jobs = useMemo(
    () => new Map(data["job-profiles"].map((item) => [item.job_id, item.title])),
    [data["job-profiles"]],
  );
  const activeJobs = useMemo(
    () => data["job-profiles"].filter((item) => item.status === "active"),
    [data["job-profiles"]],
  );
  const departments = useMemo(
    () => new Map(data.departments.map((item) => [item.department_id, item.name])),
    [data.departments],
  );
  const locations = useMemo(
    () => new Map(data.locations.map((item) => [item.location_id, item.name])),
    [data.locations],
  );
  const holidayCalendars = useMemo(
    () =>
      new Map(
        (data["holiday-calendars"] || []).map((item) => [item.holiday_calendar_id, item.name]),
      ),
    [data["holiday-calendars"]],
  );
  const schedules = useMemo(
    () => new Map((data["work-schedules"] || []).map((item) => [item.schedule_id, item.name])),
    [data["work-schedules"]],
  );
  const managers = useMemo(
    () => new Map(data.employees.map((item) => [item.employee_id, item.name])),
    [data.employees],
  );
  const userByEmployee = useMemo(
    () => new Map(data.users.map((item) => [item.employee_id, item])),
    [data.users],
  );

  const defaults = () => {
    const employee_id = `employee-${crypto.randomUUID()}`;
    return {
      employee_id,
      employee_number: `${user.tenant_id.toUpperCase()}-${employee_id.slice(-8).toUpperCase()}`,
      name: "",
      job_id: activeJobs[0]?.job_id || "",
      manager_id: "",
      department_id: data.departments[0]?.department_id || "",
      location_id: data.locations[0]?.location_id || "",
      holiday_calendar_id: data["holiday-calendars"][0]?.holiday_calendar_id || "",
      schedule_id: data["work-schedules"][0]?.schedule_id || "",
      start_date: new Date().toISOString().slice(0, 10),
      status: "active",
      account_enabled: false,
      account_exists: false,
      email: "",
      password: "",
      roles: ["Employee"],
    };
  };

  const rows = useMemo(
    () =>
      data.employees
        .filter(
          (item) =>
            (status === "all" || item.status === status) &&
            (department === "all" || item.department_id === department) &&
            (job === "all" || item.job_id === job) &&
            (location === "all" || item.location_id === location) &&
            `${item.name} ${item.employee_number}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .sort((a, b) => {
          const left = String(
            sort === "department"
              ? departments.get(a.department_id)
              : sort === "job"
                ? jobs.get(a.job_id)
                : sort === "location"
                  ? locations.get(a.location_id)
                  : a.name,
          ).toLowerCase();
          const right = String(
            sort === "department"
              ? departments.get(b.department_id)
              : sort === "job"
                ? jobs.get(b.job_id)
                : sort === "location"
                  ? locations.get(b.location_id)
                  : b.name,
          ).toLowerCase();
          return left.localeCompare(right);
        }),
    [data.employees, status, department, job, location, query, sort, departments, jobs, locations],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const activeCount = useMemo(
    () => data.employees.filter((item) => item.status === "active").length,
    [data.employees],
  );
  const provisionedCount = useMemo(
    () => data.employees.filter((item) => userByEmployee.has(item.employee_id)).length,
    [data.employees, userByEmployee],
  );
  const activeFilterCount =
    (status !== "all" ? 1 : 0) +
    (department !== "all" ? 1 : 0) +
    (job !== "all" ? 1 : 0) +
    (location !== "all" ? 1 : 0);
  const hasFilters =
    Boolean(query.trim()) ||
    activeFilterCount > 0 ||
    sort !== "name";
  const clearFilters = () => setView({ ...viewDefaults, status: "all" });

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const openCreate = () => {
    setForm(defaults());
    setModal("create");
  };
  const accountRole = (account) =>
    account?.capabilities?.includes("users:write")
      ? "HR Manager"
      : account?.capabilities?.includes("leave:approve")
        ? "Reporting Manager"
        : "Employee";
  const openEdit = (item) => {
    const account = userByEmployee.get(item.employee_id);
    const roles = [accountRole(account)];
    setForm({
      ...defaults(),
      ...item,
      manager_id: item.manager_id || "",
      schedule_id: item.work_schedule?.schedule_id || "",
      account_enabled: false,
      account_exists: Boolean(account),
      email: account?.email || "",
      roles,
      initial_roles: roles,
      password: "",
    });
    setModal(item);
  };
  const copyInvitationLink = async (url) => {
    if (!url) return false;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
    window.prompt("Copy this one-time invitation link:", url);
    return false;
  };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const body = {
      ...(modal === "create" ? { employee_id: form.employee_id } : {}),
      employee_number: form.employee_number,
      name: form.name,
      job_id: form.job_id,
      manager_id: form.manager_id || null,
      department_id: form.department_id,
      location_id: form.location_id,
      holiday_calendar_id: form.holiday_calendar_id,
      work_schedule: { schedule_id: form.schedule_id },
      start_date: form.start_date,
      status: form.status,
    };
    try {
      if ((modal === "create" || !form.account_exists) && form.account_enabled)
        body.account = { enabled: true, email: form.email, invite: true, roles: form.roles };
      else if (form.account_exists && form.roles[0] !== form.initial_roles[0])
        body.account = { roles: form.roles };
      const result =
        modal === "create"
          ? await api.createDirectoryEntry(body)
          : await api.updateDirectoryEntry(modal.employee_id, body);
      const copied = result?.account?.invite_url
        ? await copyInvitationLink(result.account.invite_url)
        : false;
      notify(
        result?.account?.invite_url
          ? `${modal === "create" ? "Employee added" : "Employee updated"}. ${copied ? "The one-time invitation link was copied." : "Copy the one-time invitation link from the prompt."}`
          : modal === "create"
            ? "Employee added to the directory."
            : result?.account?.changed
              ? "Employee assignment and portal role updated."
              : body.account?.enabled
                ? "Employee updated and portal login created."
                : "Employee assignment updated.",
      );
      setModal(null);
      if (modal?.employee_id === user?.employee_id && result?.account?.changed)
        onUserChange(await api.me());
      else await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const resetPassword = async (item) => {
    if (
      !window.confirm(
        `Generate a password reset link for ${item.name}? Their current password remains active until they use the link.`,
      )
    )
      return;
    if (busy) return;
    setBusy(true);
    try {
      const result = await api.resetDirectoryPassword(item.employee_id);
      const copied = await copyInvitationLink(result.invite_url);
      notify(
        copied
          ? "Password reset link copied. Share it securely with the employee."
          : "Copy the password reset link from the prompt.",
      );
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Employee directory"
        detail="Tenant-scoped employees, reporting assignments, and portal access."
        action={
          <Button
            className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
            onClick={openCreate}
          >
            Add employee
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {data.employees.length}{" "}
        {data.employees.length === 1 ? "employee" : "employees"} · {activeCount} active ·{" "}
        {provisionedCount} with login
      </p>

      <div className="flex flex-col gap-2.5 sm:gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem] 2xl:w-80">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search employees"
            value={query}
            onChange={(event) => setView({ query: event.target.value, page: "1" })}
            placeholder="Search employee name or number…"
            className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5 2xl:justify-end">
          <button
            type="button"
            aria-expanded={mobileFiltersOpen}
            aria-controls="directory-mobile-filters"
            onClick={() => setMobileFiltersOpen((open) => !open)}
            className={`order-1 flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:hidden ${
              mobileFiltersOpen || activeFilterCount > 0
                ? "border-[#4A4A4A] bg-[#202020] text-white"
                : "border-[#2E2E2E] bg-[#161616] text-[#E5E5E5]"
            }`}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#A3A3A3]" aria-hidden="true" />
              <span className="truncate">
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[#A3A3A3] transition-transform duration-150 ${
                mobileFiltersOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          <div
            id="directory-mobile-filters"
            className={`${
              mobileFiltersOpen ? "grid grid-cols-2 gap-2.5" : "hidden"
            } order-3 col-span-2 sm:order-1 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5`}
          >
            <div className="w-full sm:w-36">
              <select
                aria-label="Employee status filter"
                value={status}
                onChange={(event) => setView({ status: event.target.value, page: "1" })}
                className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <div className="w-full sm:w-44">
              <select
                aria-label="Department filter"
                value={department}
                onChange={(event) => setView({ department: event.target.value, page: "1" })}
                className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
              >
                <option value="all">All departments</option>
                {data.departments.map((item) => (
                  <option value={item.department_id} key={item.department_id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-44">
              <select
                aria-label="Job filter"
                value={job}
                onChange={(event) => setView({ job: event.target.value, page: "1" })}
                className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
              >
                <option value="all">All jobs</option>
                {data["job-profiles"].map((item) => (
                  <option value={item.job_id} key={item.job_id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-40">
              <select
                aria-label="Location filter"
                value={location}
                onChange={(event) => setView({ location: event.target.value, page: "1" })}
                className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
              >
                <option value="all">All locations</option>
                {data.locations.map((item) => (
                  <option value={item.location_id} key={item.location_id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="order-2 w-full sm:order-2 sm:w-40">
            <select
              aria-label="Sort employees"
              value={sort}
              onChange={(event) => setView({ sort: event.target.value, page: "1" })}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
            >
              <option value="name">Sort: Name</option>
              <option value="department">Sort: Department</option>
              <option value="job">Sort: Job</option>
              <option value="location">Sort: Location</option>
            </select>
          </div>

          {hasFilters ? (
            <div className="order-4 col-span-2 flex justify-end sm:order-3 sm:col-span-1 sm:block">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 px-2.5 text-xs sm:h-10 sm:px-3 sm:text-sm"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {visible.length ? (
        <>
          <div
            role="region"
            aria-label="Employee directory list (mobile)"
            className="border-t border-[#262626] sm:hidden"
          >
            <div className="divide-y divide-[#1F1F1F]">
              {visible.map((item) => (
                <div
                  key={item.employee_id}
                  onClick={() => setDetailItem(item)}
                  className="flex cursor-pointer items-center justify-between gap-2.5 py-3.5 transition-colors active:bg-white/[0.04]"
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDetailItem(item);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                      {initials(item.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[#A3A3A3]">
                        {jobs.get(item.job_id) || "—"} · {item.employee_number}
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Status value={item.status} minimal />
                    <CardMoreMenu
                      borderless
                      label={item.name}
                      items={[
                        { label: "View details", icon: Eye, onSelect: () => setDetailItem(item) },
                        { label: "Edit", icon: Pencil, onSelect: () => openEdit(item) },
                        userByEmployee.has(item.employee_id)
                          ? { label: "Reset password", icon: KeyRound, onSelect: () => resetPassword(item) }
                          : null,
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
            <Pagination
              cardlessOnMobile
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={rows.length}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          </div>

          <div className="hidden sm:block">
            <ResponsiveDataTable
              ariaLabel="Employee directory"
          rows={visible}
          tableMinWidthClass="lg:min-w-[680px]"
          getRowKey={(item) => item.employee_id}
          getRowLabel={(item) => item.name}
          onRowClick={(item) => setDetailItem(item)}
          getMobileActions={(item) => [
            { label: "View details", icon: Eye, onSelect: () => setDetailItem(item) },
            { label: "Edit", icon: Pencil, onSelect: () => openEdit(item) },
            userByEmployee.has(item.employee_id)
              ? { label: "Reset password", icon: KeyRound, onSelect: () => resetPassword(item) }
              : null,
          ]}
          columns={[
            {
              key: "employee",
              label: "Employee",
              isPrimary: true,
              renderCardPrimary: (item) => (
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                    {initials(item.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="wrap-anywhere font-semibold text-white">{item.name}</div>
                    <div className="wrap-anywhere mt-0.5 text-xs font-normal tabular-nums text-[#A3A3A3]">
                      {item.employee_number}
                    </div>
                  </div>
                </div>
              ),
              render: (item) => (
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className="flex w-full min-w-0 items-center gap-3 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                    {initials(item.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-white transition-colors group-hover:text-accent">
                      {item.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs tabular-nums text-[#A3A3A3]">
                      {item.employee_number}
                    </span>
                  </span>
                </button>
              ),
            },
            {
              key: "job",
              label: "Job",
              priority: "high",
              cellClassName: "text-[#E5E5E5]",
              render: (item) => jobs.get(item.job_id) || "—",
            },
            {
              key: "department",
              label: "Department",
              priority: "low",
              cellClassName: "text-[#D4D4D4]",
              render: (item) => departments.get(item.department_id) || "—",
            },
            {
              key: "status",
              label: "Status",
              isStatus: true,
              cellClassName: "whitespace-nowrap",
              render: (item) => <Status value={item.status} />,
            },
            {
              key: "actions",
              label: "Actions",
              align: "right",
              isActions: true,
              cellClassName: "whitespace-nowrap",
              render: (item) => (
                <div className="inline-flex items-center justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openEdit(item)}>
                    Edit
                  </Button>
                  {userByEmployee.has(item.employee_id) ? (
                    <Button size="sm" variant="outline" onClick={() => resetPassword(item)}>
                      Reset password
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
          footer={
            <Pagination
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={rows.length}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          }
        />
          </div>
        </>
      ) : (
        <Empty title="No employees match" detail="Clear the filters or add an employee." />
      )}

      {detailItem ? (
        <Modal
          title="Employee details"
          closeDisabled={busy}
          close={() => setDetailItem(null)}
          maxWidth="max-w-xl"
        >
          {(() => {
            const account = userByEmployee.get(detailItem.employee_id);
            const scheduleId = detailItem.work_schedule?.schedule_id;
            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-[#2E2E2E] bg-[#1F1F1F] text-sm font-semibold text-white">
                      {initials(detailItem.name)}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-white">
                        {detailItem.name}
                      </h2>
                      <p className="mt-0.5 truncate text-xs tabular-nums text-[#A3A3A3]">
                        {detailItem.employee_number}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Status value={detailItem.status} minimal />
                  </div>
                </div>

                <DetailList
                  items={[
                    { label: "Job", value: jobs.get(detailItem.job_id) || "—" },
                    { label: "Department", value: departments.get(detailItem.department_id) || "—" },
                    { label: "Reporting manager", value: managers.get(detailItem.manager_id) || "None" },
                    { label: "Location", value: locations.get(detailItem.location_id) || "—" },
                    { label: "Start date", value: date(detailItem.start_date), numeric: true },
                    { label: "Work schedule", value: schedules.get(scheduleId) || "Default schedule" },
                    { label: "Holiday calendar", value: holidayCalendars.get(detailItem.holiday_calendar_id) || "—" },
                    {
                      label: "Portal login",
                      value: account ? `${accountRole(account)} · ${account.email}` : "Not provisioned",
                      stack: Boolean(account?.email && account.email.length > 26),
                    },
                  ]}
                />

                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-4">
                  <div>
                    {account ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => resetPassword(detailItem)}
                      >
                        Reset password
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <ModalCancelButton disabled={busy} onClick={() => setDetailItem(null)}>
                      Close
                    </ModalCancelButton>
                    <ModalCancelButton
                      variant="default"
                      disabled={busy}
                      onClick={() => {
                        const target = detailItem;
                        setDetailItem(null);
                        openEdit(target);
                      }}
                    >
                      Edit employee
                    </ModalCancelButton>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {modal ? (
        <Modal
          title={modal === "create" ? "Add employee" : `Edit ${modal.name}`}
          closeDisabled={busy}
          close={() => setModal(null)}
          maxWidth="max-w-2xl"
        >
          <form className="space-y-5" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Employee number"
                value={form.employee_number}
                required
                onChange={(value) => update("employee_number", value)}
              />
              <Field
                label="Full name"
                value={form.name}
                required
                onChange={(value) => update("name", value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Job
                <select
                  aria-label="Employee job"
                  required
                  value={form.job_id}
                  onChange={(event) => update("job_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {activeJobs.map((item) => (
                    <option value={item.job_id} key={item.job_id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Department
                <select
                  aria-label="Employee department"
                  required
                  value={form.department_id}
                  onChange={(event) => update("department_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data.departments.map((item) => (
                    <option value={item.department_id} key={item.department_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Reporting manager
                <select
                  aria-label="Reporting manager"
                  value={form.manager_id}
                  onChange={(event) => update("manager_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="">No manager</option>
                  {data.employees
                    .filter((item) => item.employee_id !== modal?.employee_id && item.status === "active")
                    .map((item) => (
                      <option value={item.employee_id} key={item.employee_id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Location
                <select
                  aria-label="Employee location"
                  required
                  value={form.location_id}
                  onChange={(event) => update("location_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data.locations.map((item) => (
                    <option value={item.location_id} key={item.location_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Holiday calendar
                <select
                  aria-label="Employee holiday calendar"
                  required
                  value={form.holiday_calendar_id}
                  onChange={(event) => update("holiday_calendar_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data["holiday-calendars"].map((item) => (
                    <option value={item.holiday_calendar_id} key={item.holiday_calendar_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Work schedule
                <select
                  aria-label="Work schedule"
                  required
                  value={form.schedule_id}
                  onChange={(event) => update("schedule_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data["work-schedules"].map((item) => (
                    <option value={item.schedule_id} key={item.schedule_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Start date"
                type="date"
                required
                value={form.start_date}
                onChange={(value) => update("start_date", value)}
              />
              <label className="text-sm font-semibold text-white">
                Status
                <select
                  aria-label="Employee status"
                  value={form.status}
                  onChange={(event) => update("status", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            {modal === "create" || !form.account_exists ? (
              <div className="space-y-3 rounded-[12px] border border-[#262626] bg-[#161616] p-4">
                <p className="text-sm font-semibold text-white">Portal access</p>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#E5E5E5]">
                  <input
                    type="checkbox"
                    checked={form.account_enabled}
                    onChange={(event) => update("account_enabled", event.target.checked)}
                    className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                  />
                  Create portal login and invitation link
                </label>
                {form.account_enabled ? (
                  <div className="grid gap-4 pt-1 sm:grid-cols-2">
                    <Field
                      label="Login email"
                      type="email"
                      required
                      value={form.email}
                      onChange={(value) => update("email", value)}
                    />
                    <label className="text-sm font-semibold text-white">
                      Role
                      <select
                        aria-label="Portal role"
                        value={form.roles[0]}
                        onChange={(event) => update("roles", [event.target.value])}
                        className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                      >
                        <option>Employee</option>
                        <option>Reporting Manager</option>
                        <option>HR Manager</option>
                      </select>
                    </label>
                    <p className="text-xs text-[#A3A3A3] sm:col-span-2">
                      Saving creates a one-time invitation link. No email is sent and no password is
                      requested here.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : form.account_exists ? (
              <div className="space-y-3 rounded-[12px] border border-[#262626] bg-[#161616] p-4">
                <p className="text-sm font-semibold text-white">Portal access</p>
                <label className="block text-sm font-semibold text-white">
                  Role
                  <select
                    aria-label="Portal role"
                    value={form.roles[0]}
                    onChange={(event) => update("roles", [event.target.value])}
                    className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                  >
                    <option>Employee</option>
                    <option>Reporting Manager</option>
                    <option>HR Manager</option>
                  </select>
                </label>
                <p className="text-xs text-[#A3A3A3]">
                  Role changes take effect on the account&apos;s next request and are recorded in the
                  audit log.
                </p>
              </div>
            ) : null}
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton disabled={busy} onClick={() => setModal(null)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving employee…" : "Save employee"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function LegacyDirectory({ data }) {
  const [query, setQuery] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const jobs = new Map(
    data["job-profiles"].map((item) => [item.job_id, item.title]),
  );
  const departments = new Map(
    data.departments.map((item) => [item.department_id, item.name]),
  );
  const locations = new Map(
    data.locations.map((item) => [item.location_id, item.name]),
  );
  const managers = new Map(
    data.employees.map((item) => [item.employee_id, item.name]),
  );
  const rows = data.employees
    .filter(
      (item) =>
        (includeInactive || item.status === "active") &&
        `${item.name} ${item.employee_number}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-5">
      <Header
        title="Employee directory"
        detail="Tenant-scoped employees and assignments."
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Search employees" value={query} onChange={setQuery} />
        </div>
        <label className="flex h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          Include inactive
        </label>
      </div>
      {rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((item) => (
            <Card key={item.employee_id}>
              <CardContent className="flex items-center gap-4 pt-6">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-secondary font-extrabold">
                  {initials(item.name)}
                </div>
                <div>
                  <h2>{item.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {item.employee_number} ·{" "}
                    {jobs.get(item.job_id) || item.job_id}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {departments.get(item.department_id)} ·{" "}
                    {locations.get(item.location_id)}
                  </p>
                  <p className="mb-2 text-xs text-muted-foreground">
                    Manager: {managers.get(item.manager_id) || "None"} · Started{" "}
                    {date(item.start_date)}
                  </p>
                  <Status value={item.status} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty
          title="No employees match"
          detail="Clear the search or include inactive employees."
        />
      )}
    </div>
  );
}
function Jobs({ data, refresh, notify }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("title");
  const [modal, setModal] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const departments = data.departments;
  const [form, setForm] = useState({
    title: "",
    department_id: "",
    standard_daily_mins: 480,
    standard_weekly_mins: 2400,
    is_ot_eligible: false,
    max_daily_mins: "",
    effective_from: new Date().toISOString().slice(0, 10),
  });

  useEffect(() => {
    if (departments[0] && !form.department_id)
      setForm((value) => ({
        ...value,
        department_id: departments[0].department_id,
      }));
  }, [departments, form.department_id]);

  const departmentsById = useMemo(
    () => new Map((data.departments || []).map((item) => [item.department_id, item.name])),
    [data.departments],
  );

  const assignedCountByJob = useMemo(() => {
    const counts = new Map();
    for (const emp of data.employees || []) {
      if (emp.status === "active" && emp.job_id) {
        counts.set(emp.job_id, (counts.get(emp.job_id) || 0) + 1);
      }
    }
    return counts;
  }, [data.employees]);

  const rows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (data["job-profiles"] || [])
      .filter((item) => {
        if (status !== "all" && item.status !== status) return false;
        if (!normalized) return true;
        const departmentName = departmentsById.get(item.department_id) || "";
        return `${item.title} ${departmentName}`.toLowerCase().includes(normalized);
      })
      .sort((left, right) => {
        if (sort === "employees") {
          return (
            (assignedCountByJob.get(right.job_id) || 0) -
              (assignedCountByJob.get(left.job_id) || 0) ||
            String(left.title || "").localeCompare(String(right.title || ""))
          );
        }
        if (sort === "department") {
          const leftDept = departmentsById.get(left.department_id) || "";
          const rightDept = departmentsById.get(right.department_id) || "";
          return (
            leftDept.localeCompare(rightDept) ||
            String(left.title || "").localeCompare(String(right.title || ""))
          );
        }
        return String(left.title || "").localeCompare(String(right.title || ""));
      });
  }, [data, status, query, sort, departmentsById, assignedCountByJob]);

  const allJobs = data["job-profiles"] || [];
  const activeCount = useMemo(
    () => allJobs.filter((item) => item.status === "active").length,
    [allJobs],
  );
  const otCount = useMemo(
    () => allJobs.filter((item) => item.status === "active" && item.is_ot_eligible).length,
    [allJobs],
  );
  const hasFilters = Boolean(query.trim()) || status !== "all" || sort !== "title";
  const clearFilters = () => {
    setQuery("");
    setStatus("all");
    setSort("title");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api.create("job-profiles", {
        ...form,
        standard_daily_mins: Number(form.standard_daily_mins),
        standard_weekly_mins: Number(form.standard_weekly_mins),
        max_daily_mins:
          form.max_daily_mins === "" ? null : Number(form.max_daily_mins),
        effective_to: null,
        status: "active",
      });
      setModal(false);
      notify("Job profile created.");
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (item) => {
    if (
      !window.confirm(
        `Deactivate ${item.title}? Assigned employees keep their historical job reference.`,
      )
    )
      return;
    try {
      await api.update("job-profiles", item.job_id, {
        ...item,
        status: "inactive",
      });
      notify("Job profile deactivated.");
      setSelectedJob((current) =>
        current?.job_id === item.job_id ? { ...item, status: "inactive" } : current,
      );
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Jobs and policies"
        detail="Effective-dated tenant job profiles and work limits."
        action={
          <Button
            className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
            onClick={() => setModal(true)}
          >
            Create job
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {allJobs.length} job {allJobs.length === 1 ? "profile" : "profiles"} · {activeCount} active
        {" · "}
        {otCount} overtime eligible
      </p>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search job profiles"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search job title or department…"
            className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end sm:gap-3">
          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center sm:gap-3">
            <select
              aria-label="Job profile status filter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-40 sm:text-sm"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              aria-label="Sort job profiles"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-44 sm:text-sm"
            >
              <option value="title">Sort: Title</option>
              <option value="department">Sort: Department</option>
              <option value="employees">Sort: Assigned</option>
            </select>
          </div>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs sm:h-10 sm:px-3 sm:text-sm"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {rows.length ? (
        <>
          <div
            role="region"
            aria-label="Job profiles summary list"
            className="overflow-hidden border-t border-[#262626] md:hidden"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="w-full max-w-0 py-2.5 pr-3 font-semibold">
                    Job profile
                  </th>
                  <th scope="col" className="whitespace-nowrap py-2.5 pl-2 text-right font-semibold">
                    Schedule & status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F1F]">
                {rows.map((item) => {
                  const departmentName = departmentsById.get(item.department_id) || "Unassigned";
                  const assignedCount = assignedCountByJob.get(item.job_id) || 0;
                  return (
                    <tr
                      key={item.job_id}
                      onClick={() => setSelectedJob(item)}
                      className="cursor-pointer transition-colors active:bg-white/[0.04]"
                    >
                      <td className="w-full max-w-0 py-3.5 pr-3 align-middle">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedJob(item);
                          }}
                          className="block w-full min-w-0 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span className="block truncate text-sm font-semibold text-white">
                            {item.title}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-[#A3A3A3]">
                            {departmentName} · {assignedCount}{" "}
                            {assignedCount === 1 ? "person" : "people"}
                          </span>
                        </button>
                      </td>
                      <td className="py-3.5 pl-2 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="text-right">
                            <p className="text-xs font-medium tabular-nums text-[#E5E5E5]">
                              {formatHoursMins(item.standard_daily_mins)} ·{" "}
                              {formatHoursMins(item.standard_weekly_mins)}
                            </p>
                            <div className="mt-0.5 flex justify-end whitespace-nowrap">
                              <Status value={item.status} minimal />
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="hidden grid-cols-2 gap-4 md:grid">
            {rows.map((item) => {
              const departmentName = departmentsById.get(item.department_id) || "Unassigned";
              const assignedCount = assignedCountByJob.get(item.job_id) || 0;
              return (
                <article
                  key={item.job_id}
                  className="flex min-w-0 flex-col justify-between rounded-[12px] border border-[#262626] bg-[#121212] p-5 transition-colors hover:border-[#363636]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold tracking-tight text-white">
                          {item.title}
                        </h2>
                        <p className="mt-1 truncate text-xs text-[#A3A3A3]">
                          {departmentName}
                          {item.effective_from ? ` · Effective ${date(item.effective_from)}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <Status value={item.status} />
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-4 border-y border-[#1F1F1F] py-4">
                      <div>
                        <p className="text-[11px] font-medium text-[#8E8E8E]">Daily schedule</p>
                        <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                          {formatHoursMins(item.standard_daily_mins)}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-[#8E8E8E]">
                          {item.standard_daily_mins} min
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#8E8E8E]">Weekly schedule</p>
                        <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                          {formatHoursMins(item.standard_weekly_mins)}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-[#8E8E8E]">
                          {item.standard_weekly_mins} min
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#8E8E8E]">Assigned</p>
                        <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                          {assignedCount} {assignedCount === 1 ? "person" : "people"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#8E8E8E]">Active roster</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-medium text-[#B3B3B3]">
                      {item.is_ot_eligible
                        ? "Overtime eligible"
                        : "Standard schedule · limit exceptions only"}
                      {item.max_daily_mins ? ` · Max ${formatHoursMins(item.max_daily_mins)}/day` : ""}
                    </p>
                    {item.status === "active" ? (
                      <Button size="sm" variant="outline" onClick={() => deactivate(item)}>
                        Deactivate
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <Empty
          title="No jobs match"
          detail="Clear the search or create a job profile."
        />
      )}

      {selectedJob ? (
        <Modal
          title={selectedJob.title}
          subtitle={`${departmentsById.get(selectedJob.department_id) || "Unassigned"}${
            selectedJob.effective_from ? ` · Effective ${date(selectedJob.effective_from)}` : ""
          }`}
          close={() => setSelectedJob(null)}
          maxWidth="max-w-md"
        >
          {(() => {
            const assignedCount = assignedCountByJob.get(selectedJob.job_id) || 0;
            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#A3A3A3]">Status</span>
                  <Status value={selectedJob.status} minimal />
                </div>

                <DetailList
                  items={[
                    {
                      label: "Daily schedule",
                      value: `${formatHoursMins(selectedJob.standard_daily_mins)} (${selectedJob.standard_daily_mins} min)`,
                      numeric: true,
                    },
                    {
                      label: "Weekly schedule",
                      value: `${formatHoursMins(selectedJob.standard_weekly_mins)} (${selectedJob.standard_weekly_mins} min)`,
                      numeric: true,
                    },
                    {
                      label: "Assigned",
                      value: `${assignedCount} ${assignedCount === 1 ? "person" : "people"}`,
                      numeric: true,
                    },
                    {
                      label: "Overtime policy",
                      value: selectedJob.is_ot_eligible ? "Overtime eligible" : "Standard",
                    },
                    {
                      label: "Daily limit",
                      value: selectedJob.max_daily_mins
                        ? `Max ${formatHoursMins(selectedJob.max_daily_mins)}/day`
                        : "Limit exceptions only",
                      numeric: Boolean(selectedJob.max_daily_mins),
                    },
                  ]}
                />

                <div
                  className={`grid gap-2.5 border-t border-white/10 pt-4 ${
                    selectedJob.status === "active" ? "grid-cols-2 sm:flex sm:justify-end" : ""
                  }`}
                >
                  {selectedJob.status === "active" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 w-full sm:w-auto"
                      onClick={() => deactivate(selectedJob)}
                    >
                      Deactivate
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-10 w-full sm:w-auto"
                    onClick={() => setSelectedJob(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {modal && (
        <Modal
          title="Create job profile"
          closeDisabled={busy}
          close={() => setModal(false)}
          maxWidth="max-w-lg"
        >
          <form className="space-y-5" onSubmit={submit}>
            <p className="text-sm leading-relaxed text-[#A3A3A3]">
              Configure working hour targets, overtime rules, and effective dates for a role.
            </p>
            <div className="space-y-5">
              <Field
                label="Title"
                placeholder="e.g. Operations Coordinator"
                value={form.title}
                required
                autoFocus
                onChange={(v) => setForm({ ...form, title: v })}
              />
              <label className="block text-sm font-semibold text-white">
                Department
                <select
                  aria-label="Department"
                  required
                  value={form.department_id}
                  onChange={(e) =>
                    setForm({ ...form, department_id: e.target.value })
                  }
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {departments.map((item) => (
                    <option key={item.department_id} value={item.department_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Daily minutes"
                  type="number"
                  min="0"
                  value={form.standard_daily_mins}
                  onChange={(v) => setForm({ ...form, standard_daily_mins: v })}
                />
                <Field
                  label="Weekly minutes"
                  type="number"
                  min="0"
                  value={form.standard_weekly_mins}
                  onChange={(v) => setForm({ ...form, standard_weekly_mins: v })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Maximum daily minutes"
                  type="number"
                  min={form.standard_daily_mins}
                  placeholder="Optional"
                  value={form.max_daily_mins}
                  onChange={(v) => setForm({ ...form, max_daily_mins: v })}
                />
                <Field
                  label="Effective from"
                  type="date"
                  value={form.effective_from}
                  required
                  onChange={(v) => setForm({ ...form, effective_from: v })}
                />
              </div>
              <label className="inline-flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]">
                <input
                  type="checkbox"
                  checked={form.is_ot_eligible}
                  onChange={(e) =>
                    setForm({ ...form, is_ot_eligible: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                />
                <span>Overtime eligible</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton disabled={busy} onClick={() => setModal(false)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating job…" : "Create job"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export {
  Departments,
  Directory,
  Jobs,
};
