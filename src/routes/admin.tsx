import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  FileCheck,
  LogOut,
  Plus,
  Search,
  Users,
  Clock,
  CheckCircle2,
  Calendar as CalIcon,
  Upload,
  Trash2,
  Pencil,
  Loader2,
  IndianRupee,
  AlertTriangle,
  UserCog,
  BarChart3,
  History,
  KeyRound,
  StickyNote,
  ShieldCheck,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { usePermissions } from "@/hooks/use-permissions";
import { UserMenu } from "@/components/UserMenu";
import {
  createCustomer,
  updateCustomer,
  deleteCustomer,
  addInternalNote,
  deleteInternalNote,
  resolveAlert,
  addCustomerRemark,

} from "@/lib/customer-admin.functions";
import {
  createStaff,
  updateStaff,
  deleteStaff,
  resetStaffPassword,
} from "@/lib/staff-admin.functions";
import {
  AGREEMENT_TYPES,
  STATUS_STEPS,
  statusLabel,
  WORK_TYPES,
  REGISTRATION_HANDLING_TYPES,
  PENDING_OPTIONS,
  NOC_OPTIONS,
  type RegistrationStatus,
} from "@/lib/status";

import { KycPanel } from "@/components/KycPanel";
import { WorkflowDashboard } from "@/components/WorkflowDashboard";
import { MasterModule } from "@/components/MasterModule";
import { EnquiryModule } from "@/components/EnquiryModule";

import { useMasters } from "@/hooks/use-masters";
import { deriveCommission, deriveFinance } from "@/lib/field-config";
import { istDate, isCompleted, workflowStatusOf } from "@/lib/overview-metrics";
import { isPasswordLongEnough, passwordsMatch, PASSWORD_MIN_LENGTH_ERROR } from "@/lib/password-policy";

import {
  listVerificationPartners,
  assignVerificationCase,
} from "@/lib/verification.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — SMART FUTURE GROUP" },
      { name: "description", content: "SMART FUTURE GROUP internal workflow administration." },
      { property: "og:title", content: "Admin — SMART FUTURE GROUP" },
      { property: "og:description", content: "SMART FUTURE GROUP internal workflow administration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPanel,
});

type Customer = {
  id: string;
  customer_name: string;
  mobile_number: string;
  customer_email: string | null;
  application_number: string;
  agreement_type: string;
  property_address: string | null;
  registration_date: string;
  current_status: RegistrationStatus;
  appointment_date: string | null;
  appointment_location: string | null;
  payment_status: "pending" | "partial" | "paid";
  payment_amount: number | null;
  agreement_charges: number | null;
  registration_charges: number | null;
  service_charges: number | null;
  other_charges: number | null;
  total_amount: number | null;
  payment_received: number | null;
  balance_amount: number | null;
  payment_method: string | null;
  payment_date: string | null;
  assigned_staff_id: string | null;
  agreement_pdf_path: string | null;
  notes: string | null;
  created_at: string;
  last_contacted_at: string | null;
};

type Staff = {
  id: string;
  full_name: string;
  designation: string;
  mobile_number: string;
  email: string;
  username: string | null;
  profile_photo_url: string | null;
  joining_date: string;
  is_active: boolean;
  user_id: string | null;
};

const PIE_COLORS = ["#0f2a56", "#c8a24a", "#1f6f4a", "#c85450", "#5b6cbd", "#8a5cbf", "#c17a2f", "#3b7a8a"];

const INR = (n: number | null | undefined) =>
  `₹${(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function AdminPanel() {
  const navigate = useNavigate();
  const { session, loading, hasBackofficeAccess } = useSession();
  const perm = usePermissions();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState("workflow");

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [staffCreateOpen, setStaffCreateOpen] = useState(false);
  const [staffEditing, setStaffEditing] = useState<Staff | null>(null);
  const [staffPwdFor, setStaffPwdFor] = useState<Staff | null>(null);
  const [kycFor, setKycFor] = useState<Customer | null>(null);
  const [verificationCases, setVerificationCases] = useState<any[]>([]);
  const [verificationPartners, setVerificationPartners] = useState<any[]>([]);

  const createFn = useServerFn(createCustomer);
  const updateFn = useServerFn(updateCustomer);
  const deleteFn = useServerFn(deleteCustomer);
  const createStaffFn = useServerFn(createStaff);
  const updateStaffFn = useServerFn(updateStaff);
  const deleteStaffFn = useServerFn(deleteStaff);
  const resetPwdFn = useServerFn(resetStaffPassword);
  const resolveAlertFn = useServerFn(resolveAlert);
  const addNoteFn = useServerFn(addInternalNote);
  const addRemarkFn = useServerFn(addCustomerRemark);

  const deleteNoteFn = useServerFn(deleteInternalNote);
  const listPartnersFn = useServerFn(listVerificationPartners);
  const assignCaseFn = useServerFn(assignVerificationCase);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      navigate({ to: "/" });
      return;
    }
    if (!hasBackofficeAccess) {
      navigate({ to: "/" });
      return;
    }
    load();
  }, [session, loading, hasBackofficeAccess]);

  async function load() {
    setFetching(true);
    const [cRes, sRes, vRes] = await Promise.all([
      supabase.from("customers").select("*").order("created_at", { ascending: false }),
      supabase.from("staff").select("*").order("created_at", { ascending: false }),
      supabase.from("verification_cases").select("*").order("created_at", { ascending: false }),
    ]);
    if (cRes.error) toast.error(cRes.error.message);
    if (sRes.error && sRes.error.code !== "PGRST116") toast.error(sRes.error.message);
    const errs = [cRes.error?.message, sRes.error && sRes.error.code !== "PGRST116" ? sRes.error.message : null].filter(Boolean);
    setLoadError(errs.length ? errs.join(" · ") : null);
    if (!cRes.error) setCustomers((cRes.data as Customer[]) ?? []);
    if (!sRes.error) setStaff((sRes.data as Staff[]) ?? []);
    setVerificationCases((vRes.data as any[]) ?? []);
    try {
      const partners = await listPartnersFn({});
      setVerificationPartners(partners as any[]);
    } catch {
      /* ignore for non-admins */
    }
    setFetching(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/" });
  }

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== "all" && c.current_status !== statusFilter) return false;
      if (typeFilter !== "all" && c.agreement_type !== typeFilter) return false;
      if (!query) return true;
      return (
        c.customer_name.toLowerCase().includes(query) ||
        c.mobile_number.includes(query) ||
        c.application_number.toLowerCase().includes(query)
      );
    });
  }, [customers, q, statusFilter, typeFilter]);

  // Overview works only on live (not soft-deleted) records — the same set the Workflow table shows.
  const liveCustomers = useMemo(
    () => customers.filter((c: any) => !c.deleted_at),
    [customers],
  );

  const stats = useMemo(() => {
    const today = istDate(new Date());
    const weekAgo = new Date(Date.now() - 7 * 86400000);
    let totalRev = 0, receivedRev = 0, pendingRev = 0;
    liveCustomers.forEach((c) => {
      const f = deriveFinance(c.total_amount, c.payment_received);
      totalRev += f.fees;
      receivedRev += f.received;
      pendingRev += f.balance;
    });
    const completed = liveCustomers.filter(isCompleted).length;
    return {
      total: liveCustomers.length,
      pending: liveCustomers.length - completed,
      completed,
      todayAppts: liveCustomers.filter(
        (c) => c.appointment_date && istDate(new Date(c.appointment_date)) === today,
      ).length,
      thisWeek: liveCustomers.filter((c) => new Date(c.registration_date) >= weekAgo).length,
      totalRev,
      receivedRev,
      pendingRev,
    };
  }, [liveCustomers]);

  // Charts data
  const monthlyData = useMemo(() => {
    const map = new Map<string, { month: string; registrations: number; revenue: number }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleString("en-IN", { month: "short", year: "2-digit" });
      map.set(key, { month: label, registrations: 0, revenue: 0 });
    }
    liveCustomers.forEach((c) => {
      const key = c.registration_date?.slice(0, 7);
      const row = map.get(key);
      if (row) {
        row.registrations += 1;
        row.revenue += Number(c.payment_received) || 0;
      }
    });
    return Array.from(map.values());
  }, [liveCustomers]);

  const typeDistribution = useMemo(() => {
    const map = new Map<string, number>();
    liveCustomers.forEach((c) => map.set(c.agreement_type, (map.get(c.agreement_type) ?? 0) + 1));
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [liveCustomers]);

  const statusDistribution = useMemo(() => {
    const map = new Map<string, number>();
    liveCustomers.forEach((c) => {
      const label = workflowStatusOf(c);
      map.set(label, (map.get(label) ?? 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [liveCustomers]);

  const staffPerf = useMemo(() => {
    const map = new Map<string, { name: string; total: number; completed: number }>();
    staff.forEach((s) => map.set(s.id, { name: s.full_name, total: 0, completed: 0 }));
    liveCustomers.forEach((c) => {
      if (!c.assigned_staff_id) return;
      const row = map.get(c.assigned_staff_id);
      if (row) {
        row.total += 1;
        if (isCompleted(c)) row.completed += 1;
      }
    });
    return Array.from(map.values());
  }, [staff, liveCustomers]);

  // Source (agent) analytics — volume, revenue, collection
  const sourceStats = useMemo(() => {
    const map = new Map<string, {
      name: string; jobs: number; revenue: number; received: number;
      commission: number; commissionPaid: number; commissionPending: number; commissionExcess: number;
    }>();
    customers.forEach((c: any) => {
      if (c.deleted_at) return;
      const key = (c.source_agent || "Direct / Walk-in") as string;
      const row = map.get(key) ?? {
        name: key, jobs: 0, revenue: 0, received: 0,
        commission: 0, commissionPaid: 0, commissionPending: 0, commissionExcess: 0,
      };
      row.jobs += 1;
      row.revenue += Number(c.total_amount) || 0;
      row.received += Number(c.payment_received) || 0;
      const cm = deriveCommission(c.source_commission, c.commission_paid);
      row.commission += cm.commission;
      row.commissionPaid += cm.paid;
      row.commissionPending += cm.pending;
      row.commissionExcess += cm.excess;
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [customers]);

  // Financial analytics — fees vs collected vs outstanding per month
  const financialData = useMemo(() => {
    const map = new Map<string, { month: string; fees: number; received: number; outstanding: number }>();
    customers.forEach((c: any) => {
      if (c.deleted_at) return;
      const d = new Date(c.registration_date ?? c.created_at);
      if (Number.isNaN(d.getTime())) return;
      const key = d.toLocaleString("en-IN", { month: "short", year: "2-digit" });
      const fees = Number(c.total_amount) || 0;
      const received = Number(c.payment_received) || 0;
      const row = map.get(key) ?? { month: key, fees: 0, received: 0, outstanding: 0 };
      row.fees += fees;
      row.received += received;
      row.outstanding += Math.max(0, fees - received);
      map.set(key, row);
    });
    return Array.from(map.values()).slice(-6);
  }, [customers]);

  // Smart alerts
  const alerts = useMemo(() => {
    const list: { key: string; customerId: string; type: "danger" | "warn"; text: string }[] = [];
    const now = Date.now();
    customers.forEach((c) => {
      if ((c.balance_amount ?? 0) > 0 && c.current_status === "agreement_ready") {
        list.push({
          key: `pay-${c.id}`,
          customerId: c.id,
          type: "danger",
          text: `${c.application_number} · ${c.customer_name}: ₹${c.balance_amount} pending after completion`,
        });
      }
      if (c.appointment_date) {
        const apptTime = new Date(c.appointment_date).getTime();
        if (apptTime < now && c.current_status === "appointment_scheduled") {
          list.push({
            key: `miss-${c.id}`,
            customerId: c.id,
            type: "danger",
            text: `${c.application_number} · ${c.customer_name}: appointment missed on ${new Date(c.appointment_date).toLocaleDateString("en-IN")}`,
          });
        } else if (apptTime - now > 0 && apptTime - now < 2 * 86400000) {
          list.push({
            key: `up-${c.id}`,
            customerId: c.id,
            type: "warn",
            text: `${c.application_number} · ${c.customer_name}: appointment in <48h (${new Date(c.appointment_date).toLocaleString("en-IN")})`,
          });
        }
      }
      const stale = c.last_contacted_at
        ? now - new Date(c.last_contacted_at).getTime()
        : now - new Date(c.created_at).getTime();
      if (stale > 7 * 86400000 && c.current_status !== "agreement_ready") {
        list.push({
          key: `stale-${c.id}`,
          customerId: c.id,
          type: "warn",
          text: `${c.application_number} · ${c.customer_name}: no update in ${Math.floor(stale / 86400000)} days`,
        });
      }
    });
    return list;
  }, [customers]);

  const uniqueTypes = Array.from(new Set(customers.map((c) => c.agreement_type)));

  const canAccessTab = (module: "enquiry" | "workflow" | "dashboard" | "master" | "analytics") =>
    perm.isOwner || (perm.can(module, "can_view") && perm.can(module, "menu_visible"));

  const availableTabs = [
    { value: "enquiry", module: "enquiry" as const },
    { value: "workflow", module: "workflow" as const },
    { value: "overview", module: "dashboard" as const },
    { value: "analytics", module: "analytics" as const },
    { value: "master", module: "master" as const },
  ].filter((tab) => canAccessTab(tab.module));

  useEffect(() => {
    if (perm.loading) return;
    if (!availableTabs.some((tab) => tab.value === activeTab)) {
      setActiveTab(availableTabs[0]?.value ?? "");
    }
  }, [activeTab, availableTabs, perm.loading]);

  if (loading || (!session && !loading)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-navy-gradient text-primary-foreground">
        <div className="flex w-full items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold-gradient">
              <FileCheck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest text-gold">SMART FUTURE GROUP</p>
              <p className="font-display text-base font-semibold">Admin Panel</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <UserMenu
              profile={perm.profile}
              roleName={perm.roleName}
              isOwner={perm.isOwner}
              onSignOut={signOut}
            />
          </div>
        </div>
      </header>

      <main className="w-full px-3 py-4 sm:px-4">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-3 flex w-full flex-wrap justify-start gap-1 bg-secondary p-1">
            {canAccessTab("enquiry") && (
              <TabsTrigger value="enquiry"><FileText className="mr-1.5 h-4 w-4" />Enquiry</TabsTrigger>
            )}
            {canAccessTab("workflow") && (
              <TabsTrigger value="workflow"><StickyNote className="mr-1.5 h-4 w-4" />Workflow</TabsTrigger>
            )}
            {canAccessTab("dashboard") && (
              <TabsTrigger value="overview"><BarChart3 className="mr-1.5 h-4 w-4" />Overview</TabsTrigger>
            )}
            {canAccessTab("analytics") && (
              <TabsTrigger value="analytics"><BarChart3 className="mr-1.5 h-4 w-4" />Analytics</TabsTrigger>
            )}
            {canAccessTab("master") && (
              <TabsTrigger value="master"><UserCog className="mr-1.5 h-4 w-4" />Master</TabsTrigger>
            )}
          </TabsList>

          {/* ===== ENQUIRY ===== */}
          {canAccessTab("enquiry") && (
            <TabsContent value="enquiry" className="space-y-4">
              <EnquiryModule />
            </TabsContent>
          )}

          {/* ===== WORKFLOW DASHBOARD (primary working screen) ===== */}
          {canAccessTab("workflow") && <TabsContent value="workflow" className="space-y-2">

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 shadow-elegant">
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold">Workflow Dashboard</h2>
                <p className="truncate text-xs text-muted-foreground">
                  Every field below is editable — click a cell to change it. Balance = Fees − Received.
                </p>
              </div>
              <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="h-9 shrink-0 bg-gold-gradient text-gold-foreground shadow-gold">
                    <Plus className="mr-2 h-4 w-4" /> New Registration
                  </Button>
                </DialogTrigger>
                <CustomerFormDialog
                  staff={staff}
                  partners={verificationPartners}
                  onSubmit={async (values) => {
                    try {
                      const { remarks, ...payload } = values;
                      const row: any = await createFn({ data: payload });
                      if (remarks && row?.id) {
                        await addRemarkFn({ data: { customerId: row.id, message: remarks } });
                      }
                      toast.success("Registration saved");
                      setCreateOpen(false);
                      await load();
                    } catch (e: any) {
                      toast.error(e.message);
                    }
                  }}

                />
              </Dialog>
            </div>
            <WorkflowDashboard customers={customers as any} staff={staff} onChanged={load} />
          </TabsContent>}

          {/* ===== OVERVIEW ===== */}

          {canAccessTab("dashboard") && <TabsContent value="overview" className="space-y-6">
            {loadError && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <span><AlertTriangle className="mr-1.5 inline h-4 w-4" />Couldn't load the latest figures: {loadError}</span>
                <Button size="sm" variant="outline" onClick={() => load()}>Retry</Button>
              </div>
            )}
            {fetching && customers.length === 0 ? (
              <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard icon={Users} label="Total registrations" value={String(stats.total)} />
              <StatCard icon={Clock} label="Pending" value={String(stats.pending)} tone="gold" />
              <StatCard icon={CheckCircle2} label="Completed" value={String(stats.completed)} tone="success" />
              <StatCard icon={CalIcon} label="Today's appointments" value={String(stats.todayAppts)} />
              <StatCard icon={IndianRupee} label="Total revenue" value={INR(stats.totalRev)} tone="gold" />
              <StatCard icon={IndianRupee} label="Received" value={INR(stats.receivedRev)} tone="success" />
              <StatCard icon={IndianRupee} label="Outstanding" value={INR(stats.pendingRev)} />
              <StatCard icon={Users} label="Active staff" value={String(staff.filter((s) => s.is_active).length)} />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard title="Monthly registrations & revenue (last 6 months)">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis yAxisId="left" fontSize={12} />
                    <YAxis yAxisId="right" orientation="right" fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Line yAxisId="left" type="monotone" dataKey="registrations" stroke="#0f2a56" strokeWidth={2} />
                    <Line yAxisId="right" type="monotone" dataKey="revenue" stroke="#c8a24a" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Status distribution">
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={statusDistribution} dataKey="value" nameKey="name" outerRadius={90} label>
                      {statusDistribution.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Agreement types">
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={typeDistribution} dataKey="value" nameKey="name" outerRadius={90} label>
                      {typeDistribution.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Staff workload">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={staffPerf}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="total" fill="#0f2a56" name="Assigned" />
                    <Bar dataKey="completed" fill="#c8a24a" name="Completed" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            {liveCustomers.length === 0 && !loadError && (
              <p className="text-center text-sm text-muted-foreground">No active records yet.</p>
            )}
            </>}
          </TabsContent>}

          
          {canAccessTab("master") && <TabsContent value="master">
            <MasterModule staff={staff} onStaffChanged={load} />
          </TabsContent>}

          
          {canAccessTab("analytics") && <TabsContent value="analytics">
            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard title="Financial performance — fees vs collected vs outstanding">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={financialData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip formatter={(v: any) => INR(Number(v))} />
                    <Legend />
                    <Bar dataKey="fees" fill="#0f2a56" name="Total fees" />
                    <Bar dataKey="received" fill="#2e7d5b" name="Collected" />
                    <Bar dataKey="outstanding" fill="#c8a24a" name="Outstanding" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Business by source (agent)">
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={sourceStats.map((s) => ({ name: s.name, value: s.jobs }))} dataKey="value" nameKey="name" outerRadius={90} label>
                      {sourceStats.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <div className="rounded-2xl border bg-card p-6 shadow-elegant lg:col-span-2">
                <h3 className="font-display font-semibold">Source (agent) performance</h3>
                <div className="overflow-x-auto">
                  <table className="mt-3 w-full text-sm">
                    <thead className="text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="py-2">Source</th><th>Jobs</th><th>Total fees</th>
                        <th>Collected</th><th>Outstanding</th><th>Collection %</th>
                        <th>Total commission</th><th>Commission paid</th>
                        <th>Commission pending</th><th>Commission excess</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sourceStats.length === 0 ? (
                        <tr><td colSpan={10} className="py-6 text-center text-muted-foreground">No data yet.</td></tr>
                      ) : sourceStats.map((s) => (
                        <tr key={s.name} className="border-t">
                          <td className="py-2 font-medium">{s.name}</td>
                          <td>{s.jobs}</td>
                          <td>{INR(s.revenue)}</td>
                          <td className="text-success">{INR(s.received)}</td>
                          <td className={s.revenue - s.received > 0 ? "text-destructive" : ""}>{INR(Math.max(0, s.revenue - s.received))}</td>
                          <td>{s.revenue > 0 ? Math.round((s.received / s.revenue) * 100) : 0}%</td>
                          <td>{INR(s.commission)}</td>
                          <td className="text-success">{INR(s.commissionPaid)}</td>
                          <td className={s.commissionPending > 0 ? "text-destructive" : ""}>{INR(s.commissionPending)}</td>
                          <td className={s.commissionExcess > 0 ? "text-primary" : ""}>{INR(s.commissionExcess)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <ChartCard title="Peak months">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="registrations" fill="#0f2a56" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Revenue by month">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip formatter={(v: any) => INR(Number(v))} />
                    <Bar dataKey="revenue" fill="#c8a24a" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <div className="rounded-2xl border bg-card p-6 shadow-elegant lg:col-span-2">
                <h3 className="font-display font-semibold">Staff performance</h3>
                <table className="mt-3 w-full text-sm">
                  <thead className="text-left text-xs uppercase text-muted-foreground">
                    <tr><th className="py-2">Staff</th><th>Assigned</th><th>Completed</th><th>Completion %</th></tr>
                  </thead>
                  <tbody>
                    {staffPerf.map((s) => (
                      <tr key={s.name} className="border-t">
                        <td className="py-2">{s.name}</td>
                        <td>{s.total}</td>
                        <td>{s.completed}</td>
                        <td>{s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>}
        </Tabs>
      </main>

      {editing && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <EditCustomerDialog
            customer={editing}
            staff={staff}
            onClose={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null);
              await load();
            }}
            updateFn={updateFn}
            addNoteFn={addNoteFn}
            deleteNoteFn={deleteNoteFn}
          />
        </Dialog>
      )}

      {staffEditing && (
        <Dialog open onOpenChange={(o) => !o && setStaffEditing(null)}>
          <StaffEditDialog
            staff={staffEditing}
            onClose={() => setStaffEditing(null)}
            onSaved={async () => {
              setStaffEditing(null);
              await load();
            }}
            updateFn={updateStaffFn}
          />
        </Dialog>
      )}

      {staffPwdFor && (
        <Dialog open onOpenChange={(o) => !o && setStaffPwdFor(null)}>
          <StaffPasswordDialog
            staff={staffPwdFor}
            onClose={() => setStaffPwdFor(null)}
            resetFn={resetPwdFn}
          />
        </Dialog>
      )}

      {kycFor && (
        <Dialog open onOpenChange={(o) => !o && setKycFor(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                KYC Documents · {kycFor.application_number} · {kycFor.customer_name}
              </DialogTitle>
            </DialogHeader>
            <KycPanel customerId={kycFor.id} applicationNumber={kycFor.application_number} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function VerificationControlCenter({
  cases,
  customers,
  staff,
  partners,
  onAssign,
}: {
  cases: any[];
  customers: Customer[];
  staff: Staff[];
  partners: any[];
  onAssign: (caseId: string, partner: any) => Promise<void>;
}) {
  const [fPartner, setFPartner] = useState<string>("all");
  const [fStatus, setFStatus] = useState<string>("all");
  const [fType, setFType] = useState<string>("all");
  const [fStaff, setFStaff] = useState<string>("all");
  const [fFrom, setFFrom] = useState<string>("");
  const [fTo, setFTo] = useState<string>("");

  const customerById = useMemo(() => {
    const m = new Map<string, Customer>();
    customers.forEach((c) => m.set(c.id, c));
    return m;
  }, [customers]);

  const filteredCases = useMemo(() => {
    return cases.filter((v) => {
      const cust = customerById.get(v.customer_id);
      if (fPartner !== "all" && v.assigned_partner_user_id !== fPartner) return false;
      if (fStatus !== "all" && v.status !== fStatus) return false;
      if (fType !== "all" && cust?.agreement_type !== fType) return false;
      if (fStaff !== "all" && cust?.assigned_staff_id !== fStaff) return false;
      if (fFrom && cust && new Date(cust.registration_date) < new Date(fFrom)) return false;
      if (fTo && cust && new Date(cust.registration_date) > new Date(fTo)) return false;
      return true;
    });
  }, [cases, customerById, fPartner, fStatus, fType, fStaff, fFrom, fTo]);

  const stats = useMemo(() => {
    const s = { total: filteredCases.length, pending: 0, inProgress: 0, partial: 0, completed: 0, rejected: 0, addlDocs: 0 };
    filteredCases.forEach((c) => {
      if (c.status === "pending_assignment" || c.status === "assigned") s.pending += 1;
      if (c.status === "in_progress") s.inProgress += 1;
      if (c.status === "partial_completed") s.partial += 1;
      if (c.status === "completed" || c.status === "approved") s.completed += 1;
      if (c.status === "rejected") s.rejected += 1;
      if (c.status === "additional_documents_required") s.addlDocs += 1;
    });
    return s;
  }, [filteredCases]);

  const partnerWorkload = useMemo(() => {
    const map = new Map<string, {
      name: string; total: number; pending: number; inProgress: number; partial: number;
      completed: number; rejected: number; addlDocs: number; avgDays: number;
    }>();
    partners.forEach((p) =>
      map.set(p.user_id, {
        name: p.full_name, total: 0, pending: 0, inProgress: 0, partial: 0,
        completed: 0, rejected: 0, addlDocs: 0, avgDays: 0,
      }),
    );
    const completionAges = new Map<string, number[]>();
    cases.forEach((c) => {
      const row = c.assigned_partner_user_id ? map.get(c.assigned_partner_user_id) : null;
      if (!row) return;
      row.total += 1;
      if (c.status === "pending_assignment" || c.status === "assigned") row.pending += 1;
      if (c.status === "in_progress") row.inProgress += 1;
      if (c.status === "partial_completed") row.partial += 1;
      if (c.status === "completed" || c.status === "approved") row.completed += 1;
      if (c.status === "rejected") row.rejected += 1;
      if (c.status === "additional_documents_required") row.addlDocs += 1;
      if (c.completion_date && c.assigned_at) {
        const days = (new Date(c.completion_date).getTime() - new Date(c.assigned_at).getTime()) / 86400000;
        const arr = completionAges.get(c.assigned_partner_user_id) ?? [];
        arr.push(days);
        completionAges.set(c.assigned_partner_user_id, arr);
      }
    });
    completionAges.forEach((arr, uid) => {
      const row = map.get(uid);
      if (row && arr.length) row.avgDays = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    });
    return Array.from(map.entries()).map(([uid, r]) => ({ uid, ...r }));
  }, [partners, cases]);

  const workloadTone = (pending: number) => {
    if (pending >= 20) return "bg-destructive/10 text-destructive border-destructive/40";
    if (pending >= 10) return "bg-gold/15 text-gold border-gold/40";
    return "bg-success/10 text-success border-success/40";
  };

  const statusTone = (s: string) => {
    if (s === "completed" || s === "approved") return "bg-success/15 text-success border-success/40";
    if (s === "in_progress") return "bg-primary/10 text-primary border-primary/40";
    if (s === "partial_completed" || s === "additional_documents_required") return "bg-gold/15 text-gold border-gold/40";
    if (s === "on_hold") return "bg-gold/15 text-gold border-gold/40";
    if (s === "rejected") return "bg-destructive/10 text-destructive border-destructive/40";
    return "bg-muted text-muted-foreground border-border";
  };

  const uniqueTypes = Array.from(new Set(customers.map((c) => c.agreement_type)));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <StatCard icon={ShieldCheck} label="Total" value={String(stats.total)} />
        <StatCard icon={Clock} label="Pending" value={String(stats.pending)} tone="gold" />
        <StatCard icon={Clock} label="In progress" value={String(stats.inProgress)} />
        <StatCard icon={AlertTriangle} label="Partial" value={String(stats.partial)} tone="gold" />
        <StatCard icon={CheckCircle2} label="Completed" value={String(stats.completed)} tone="success" />
        <StatCard icon={AlertTriangle} label="Rejected / Docs" value={`${stats.rejected} / ${stats.addlDocs}`} />
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border bg-card p-4 shadow-elegant sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Partner</Label>
          <Select value={fPartner} onValueChange={setFPartner}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All partners</SelectItem>
              {partners.map((p) => (
                <SelectItem key={p.user_id} value={p.user_id}>{p.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Status</Label>
          <Select value={fStatus} onValueChange={setFStatus}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="pending_assignment">Pending</SelectItem>
              <SelectItem value="assigned">Assigned</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="partial_completed">Partial Completed</SelectItem>
              <SelectItem value="additional_documents_required">Additional Docs Required</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Agreement Type</Label>
          <Select value={fType} onValueChange={setFType}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {uniqueTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Registration Staff</Label>
          <Select value={fStaff} onValueChange={setFStaff}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All staff</SelectItem>
              {staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">From date</Label>
          <Input type="date" className="mt-1" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">To date</Label>
          <Input type="date" className="mt-1" value={fTo} onChange={(e) => setFTo(e.target.value)} />
        </div>
      </div>

      {/* Workload Distribution */}
      <div className="rounded-2xl border bg-card p-6 shadow-elegant">
        <h3 className="font-display font-semibold">Verification Workload Distribution</h3>
        <p className="text-xs text-muted-foreground">
          Color: <span className="text-success">Green</span> = Healthy · <span className="text-gold">Orange</span> = Medium · <span className="text-destructive">Red</span> = High Pending Load (20+)
        </p>
        {partnerWorkload.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No verification partners yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2">Partner</th>
                  <th>Pending</th>
                  <th>In Progress</th>
                  <th>Partial</th>
                  <th>Completed</th>
                  <th>Rejected</th>
                  <th>Addl Docs</th>
                  <th>Avg Days</th>
                  <th>Completion %</th>
                  <th>Load</th>
                </tr>
              </thead>
              <tbody>
                {partnerWorkload.map((p) => {
                  const rate = p.total > 0 ? Math.round((p.completed / p.total) * 100) : 0;
                  return (
                    <tr key={p.uid} className="border-t">
                      <td className="py-2 font-medium">{p.name}</td>
                      <td>{p.pending}</td>
                      <td>{p.inProgress}</td>
                      <td>{p.partial}</td>
                      <td>{p.completed}</td>
                      <td>{p.rejected}</td>
                      <td>{p.addlDocs}</td>
                      <td>{p.avgDays}</td>
                      <td>{rate}%</td>
                      <td>
                        <span className={`rounded border px-2 py-0.5 text-xs ${workloadTone(p.pending)}`}>
                          {p.pending >= 20 ? "High" : p.pending >= 10 ? "Medium" : "Healthy"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cases table */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-elegant">
        <div className="border-b p-4">
          <h3 className="font-display font-semibold">All verification cases</h3>
          <p className="text-sm text-muted-foreground">Reassign partners and track progress.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">App #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Reg. Staff</th>
                <th className="px-4 py-3">Scheduled</th>
                <th className="px-4 py-3">Reassign</th>
              </tr>
            </thead>
            <tbody>
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-muted-foreground">
                    No verification cases match filters.
                  </td>
                </tr>
              ) : (
                filteredCases.map((v) => {
                  const cust = customerById.get(v.customer_id);
                  const regStaff = staff.find((s) => s.id === cust?.assigned_staff_id);
                  return (
                    <tr key={v.id} className="border-t hover:bg-muted/40">
                      <td className="px-4 py-3 font-mono font-semibold">{cust?.application_number ?? "—"}</td>
                      <td className="px-4 py-3">{cust?.customer_name ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded border px-2 py-0.5 text-xs ${statusTone(v.status)}`}>
                          {v.status?.replaceAll("_", " ") ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {v.assigned_partner_name ?? <span className="text-muted-foreground">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{regStaff?.full_name ?? "—"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {v.scheduled_date ? new Date(v.scheduled_date).toLocaleDateString("en-IN") : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={v.assigned_partner_user_id ?? ""}
                          onValueChange={(uid) => {
                            const p = partners.find((x) => x.user_id === uid);
                            if (p) onAssign(v.id, p);
                          }}
                        >
                          <SelectTrigger className="h-8 w-40">
                            <SelectValue placeholder="Assign partner" />
                          </SelectTrigger>
                          <SelectContent>
                            {partners.length === 0 ? (
                              <SelectItem value="none" disabled>No partners</SelectItem>
                            ) : (
                              partners.map((p) => (
                                <SelectItem key={p.user_id} value={p.user_id}>{p.full_name}</SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}



function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: any;
  label: string;
  value: string;
  tone?: "gold" | "success";
}) {
  const toneClass =
    tone === "gold"
      ? "bg-gold-gradient text-gold-foreground"
      : tone === "success"
        ? "bg-success text-success-foreground"
        : "bg-navy-gradient text-primary-foreground";
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-elegant">
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${toneClass}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="font-display text-xl font-bold">{value}</p>
        </div>
      </div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-elegant">
      <h3 className="mb-3 font-display font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function CustomerFormDialog({
  onSubmit,
  staff,
  partners,
}: {
  onSubmit: (values: any) => Promise<void>;
  staff: Staff[];
  partners: any[];
}) {
  const { optionsFor, fields } = useMasters();
  const masterPending = optionsFor("pending_item").map((label) => ({ id: label, label, is_active: true }));
  const masterStatuses = optionsFor("workflow_status").map((label) => ({ id: label, label, is_active: true }));

  /* Field Configuration is the single source of truth for label / visibility /
     mandatory / default value of every registration field. */
  const cfg = (key: string) => fields.find((f) => f.field_key === key);
  const show = (key: string) => {
    const c = cfg(key);
    return !c || (c.is_enabled && c.show_in_registration);
  };
  const lbl = (key: string, fallback: string) => cfg(key)?.label ?? fallback;
  const req = (key: string) => Boolean(cfg(key)?.is_required);
  const opts = (key: string, fallback: readonly string[]) => {
    const list = optionsFor(key);
    return list.length ? list : [...fallback];
  };

  const [values, setValues] = useState({
    registrationDate: new Date().toISOString().slice(0, 10),
    tokenNumber: "",
    sourceAgent: "",
    customerName: "",
    mobileNumber: "",
    customerEmail: "",
    propertyAddress: "",
    workType: WORK_TYPES[0],
    registrationHandlingType: REGISTRATION_HANDLING_TYPES[0],
    assignedStaffId: "",
    verificationPartnerUserId: "",
    verificationNocStatus: NOC_OPTIONS[0],
    totalFees: "",
    paymentReceived: "",
    sourceCommission: "",
    commissionPaid: "",
    pendingItem: "",
    workflowStatus: "",
    pendingOther: "",
    statusOther: "",
    currentStatus: "application_created" as string,
    appointmentDate: "",
    appointmentTime: "",
    remarks: "",
  });
  const [busy, setBusy] = useState(false);
  const defaultsApplied = useRef(false);

  // Apply configured default values once the configuration has loaded.
  useEffect(() => {
    if (defaultsApplied.current || fields.length === 0) return;
    defaultsApplied.current = true;
    const map: Record<string, keyof typeof values> = {
      source_agent: "sourceAgent",
      work_type: "workType",
      registration_handling_type: "registrationHandlingType",
      verification_noc_status: "verificationNocStatus",
      pending_item: "pendingItem",
      workflow_status: "workflowStatus",
      payment_method: "paymentMethod" as any,
      appointment_time: "appointmentTime",
      notes: "remarks",
    };
    const patch: Record<string, string> = {};
    for (const f of fields) {
      const target = map[f.field_key];
      if (target && f.default_value) patch[target as string] = f.default_value;
    }
    if (Object.keys(patch).length) setValues((v) => ({ ...v, ...patch }));
  }, [fields]);

  const fees = Number(values.totalFees) || 0;
  const received = Number(values.paymentReceived) || 0;
  const balance = Math.max(0, fees - received);
  const commission = deriveCommission(values.sourceCommission, values.commissionPaid);

  const missingRequired = fields
    .filter((f) => f.is_enabled && f.show_in_registration && f.is_required)
    .filter((f) => {
      const key: Record<string, string> = {
        registration_date: values.registrationDate,
        token_number: values.tokenNumber,
        source_agent: values.sourceAgent,
        customer_name: values.customerName,
        mobile_number: values.mobileNumber,
        customer_email: values.customerEmail,
        property_address: values.propertyAddress,
        work_type: values.workType,
        registration_handling_type: values.registrationHandlingType,
        assigned_staff_id: values.assignedStaffId,
        verification_partner_user_id: values.verificationPartnerUserId,
        verification_noc_status: values.verificationNocStatus,
        total_amount: values.totalFees,
        payment_received: values.paymentReceived,
        source_commission: values.sourceCommission,
        commission_paid: values.commissionPaid,
        pending_item: values.pendingItem,
        workflow_status: values.workflowStatus,
        appointment_date: values.appointmentDate,
        appointment_time: values.appointmentTime,
        notes: values.remarks,
      };
      return f.field_key in key && !String(key[f.field_key] ?? "").trim();
    })
    .map((f) => f.label);

  return (
    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>New Registration</DialogTitle></DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-3 gap-3">
          {show("registration_date") && (
            <Field label={`${lbl("registration_date", "Date")}${req("registration_date") ? " *" : ""}`}>
              <Input type="date" value={values.registrationDate} onChange={(e) => setValues({ ...values, registrationDate: e.target.value })} />
            </Field>
          )}
          {show("token_number") && (
            <Field label={`${lbl("token_number", "Token Number")} (unique)`}>
              <Input value={values.tokenNumber} onChange={(e) => setValues({ ...values, tokenNumber: e.target.value })} placeholder="e.g. TKN-1042" />
            </Field>
          )}
          {show("source_agent") && (
            <Field label={`${lbl("source_agent", "Source (Agent)")}${req("source_agent") ? " *" : ""}`}>
              {optionsFor("source_agent").length > 0 ? (
                <Select value={values.sourceAgent} onValueChange={(v) => setValues({ ...values, sourceAgent: v })}>
                  <SelectTrigger><SelectValue placeholder="Select source..." /></SelectTrigger>
                  <SelectContent>
                    {optionsFor("source_agent").map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Input value={values.sourceAgent} onChange={(e) => setValues({ ...values, sourceAgent: e.target.value })} placeholder="Agent / walk-in" />
              )}
            </Field>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {show("customer_name") && (
            <Field label={`${lbl("customer_name", "Customer Name")} *`}>
              <Input value={values.customerName} onChange={(e) => setValues({ ...values, customerName: e.target.value })} />
            </Field>
          )}
          {show("mobile_number") && (
            <Field label={`${lbl("mobile_number", "Mobile Number")} *`}>
              <Input inputMode="numeric" value={values.mobileNumber} onChange={(e) => setValues({ ...values, mobileNumber: e.target.value })} />
            </Field>
          )}
          {show("customer_email") && (
            <Field label={`${lbl("customer_email", "Email")}${req("customer_email") ? " *" : ""}`}>
              <Input type="email" value={values.customerEmail} onChange={(e) => setValues({ ...values, customerEmail: e.target.value })} />
            </Field>
          )}
        </div>
        {show("property_address") && (
          <Field label={`${lbl("property_address", "Property Address")}${req("property_address") ? " *" : ""}`}>
            <Textarea rows={2} value={values.propertyAddress} onChange={(e) => setValues({ ...values, propertyAddress: e.target.value })} />
          </Field>
        )}
        <div className="grid grid-cols-3 gap-3">
          {show("work_type") && (
            <Field label={`${lbl("work_type", "Work Type")}${req("work_type") ? " *" : ""}`}>
              <Select value={values.workType} onValueChange={(v) => setValues({ ...values, workType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{opts("work_type", WORK_TYPES).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          {show("registration_handling_type") && (
            <Field label={`${lbl("registration_handling_type", "Registration Handling Type")}${req("registration_handling_type") ? " *" : ""}`}>
              <Select value={values.registrationHandlingType} onValueChange={(v) => setValues({ ...values, registrationHandlingType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{opts("registration_handling_type", REGISTRATION_HANDLING_TYPES).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          {show("assigned_staff_id") && (
            <Field label={`${lbl("assigned_staff_id", "Assigned Staff")} *`}>
              <Select value={values.assignedStaffId} onValueChange={(v) => setValues({ ...values, assignedStaffId: v })}>
                <SelectTrigger><SelectValue placeholder="Select staff..." /></SelectTrigger>
                <SelectContent>
                  {staff.filter((s) => s.is_active).map((s) => <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {show("verification_noc_status") && (
            <Field label={`${lbl("verification_noc_status", "Verification / NOC Status")}${req("verification_noc_status") ? " *" : ""}`}>
              <Select value={values.verificationNocStatus} onValueChange={(v) => setValues({ ...values, verificationNocStatus: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{opts("verification_noc_status", NOC_OPTIONS).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          {show("verification_partner_user_id") && (
            <Field label={`${lbl("verification_partner_user_id", "Verification Partner")}${req("verification_partner_user_id") ? " *" : ""}`}>
              <Select
                value={values.verificationPartnerUserId}
                onValueChange={(v) => setValues({ ...values, verificationPartnerUserId: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select partner..." /></SelectTrigger>
                <SelectContent>
                  {partners.length === 0 ? (
                    <SelectItem value="none" disabled>No verification partners yet</SelectItem>
                  ) : (
                    partners.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.full_name}</SelectItem>)
                  )}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3 rounded-lg border bg-secondary/30 p-3">
          {show("total_amount") && (
            <Field label={`${lbl("total_amount", "Total Fees")} (₹)`}>
              <Input type="number" value={values.totalFees} onChange={(e) => setValues({ ...values, totalFees: e.target.value })} />
            </Field>
          )}
          {show("payment_received") && (
            <Field label={`${lbl("payment_received", "Amount Received")} (₹)`}>
              <Input type="number" value={values.paymentReceived} onChange={(e) => setValues({ ...values, paymentReceived: e.target.value })} />
            </Field>
          )}
          <Field label={`${lbl("balance_amount", "Balance")} (auto)`}>
            <Input readOnly value={INR(balance)} className="font-semibold" />
          </Field>
          {show("source_commission") && (
            <Field label={`${lbl("source_commission", "Source Commission")} (₹)${req("source_commission") ? " *" : ""}`}>
              <Input type="number" value={values.sourceCommission} onChange={(e) => setValues({ ...values, sourceCommission: e.target.value })} />
            </Field>
          )}
          {show("commission_paid") && (
            <Field label={`${lbl("commission_paid", "Commission Paid")} (₹)${req("commission_paid") ? " *" : ""}`}>
              <Input type="number" value={values.commissionPaid} onChange={(e) => setValues({ ...values, commissionPaid: e.target.value })} />
            </Field>
          )}
          <Field label="Commission Pending / Excess (auto)">
            <Input
              readOnly
              className="font-semibold"
              value={commission.excess > 0 ? `${INR(commission.excess)} excess` : INR(commission.pending)}
            />
          </Field>
          <Field label="Commission Status (auto)">
            <Input readOnly value={commission.statusLabel} className="font-semibold" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {show("pending_item") && (
            <Field label={`${lbl("pending_item", "Pending")}${req("pending_item") ? " *" : ""}`}>
              <Select value={values.pendingItem} onValueChange={(v) => setValues({ ...values, pendingItem: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {masterPending.filter((p: { is_active: boolean }) => p.is_active).map((t: { id: string; label: string }) => <SelectItem key={t.id} value={t.label}>{t.label}</SelectItem>)}
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
              {values.pendingItem === "Other" && (
                <Input
                  className="mt-2"
                  placeholder="Specify pending reason (required)"
                  value={values.pendingOther}
                  onChange={(e) => setValues({ ...values, pendingOther: e.target.value })}
                />
              )}
            </Field>
          )}
          {show("workflow_status") && (
            <Field label={`${lbl("workflow_status", "Current Status")}${req("workflow_status") ? " *" : ""}`}>
              <Select value={values.workflowStatus} onValueChange={(v) => setValues({ ...values, workflowStatus: v })}>
                <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                <SelectContent>
                  {masterStatuses.filter((p: { is_active: boolean }) => p.is_active).map((t: { id: string; label: string }) => <SelectItem key={t.id} value={t.label}>{t.label}</SelectItem>)}
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
              {values.workflowStatus === "Other" && (
                <Input
                  className="mt-2"
                  placeholder="Specify status (required)"
                  value={values.statusOther}
                  onChange={(e) => setValues({ ...values, statusOther: e.target.value })}
                />
              )}
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {show("appointment_date") && (
            <Field label={`${lbl("appointment_date", "Appointment Date")}${req("appointment_date") ? " *" : ""}`}>
              <Input type="date" value={values.appointmentDate} onChange={(e) => setValues({ ...values, appointmentDate: e.target.value })} />
            </Field>
          )}
          {show("appointment_time") && (
            <Field label={`${lbl("appointment_time", "Appointment Time")}${req("appointment_time") ? " *" : ""}`}>
              <Input type="time" value={values.appointmentTime} onChange={(e) => setValues({ ...values, appointmentTime: e.target.value })} />
            </Field>
          )}
        </div>
        {show("notes") && (
          <Field label={`${lbl("notes", "Remarks")} (first message in the timeline)`}>
            <Textarea rows={2} value={values.remarks} onChange={(e) => setValues({ ...values, remarks: e.target.value })} />
          </Field>
        )}
        {missingRequired.length > 0 && (
          <p className="text-xs text-destructive">Required: {missingRequired.join(", ")}</p>
        )}
      </div>

      <DialogFooter>
        <Button
          disabled={
            busy ||
            missingRequired.length > 0 ||
            !values.customerName ||
            !values.mobileNumber ||
            !values.tokenNumber.trim() ||
            !values.assignedStaffId
          }
          onClick={async () => {
            const partner = partners.find((p) => p.user_id === values.verificationPartnerUserId);
            setBusy(true);
            try {
              await onSubmit({
                registrationDate: values.registrationDate || null,
                tokenNumber: values.tokenNumber.trim(),
                sourceAgent: values.sourceAgent || null,
                customerName: values.customerName,
                mobileNumber: values.mobileNumber,
                customerEmail: values.customerEmail || null,
                propertyAddress: values.propertyAddress || null,
                agreementType: values.workType,
                workType: values.workType,
                registrationHandlingType: values.registrationHandlingType,
                assignedStaffId: values.assignedStaffId,
                verificationPartnerUserId: partner?.user_id ?? null,
                verificationPartnerName: partner?.full_name ?? null,
                verificationNocStatus: values.verificationNocStatus,
                totalFees: Number(values.totalFees) || 0,
                paymentReceived: Number(values.paymentReceived) || 0,
                sourceCommission: Number(values.sourceCommission) || 0,
                commissionPaid: Number(values.commissionPaid) || 0,
                paymentStatus:
                  (Number(values.paymentReceived) || 0) <= 0
                    ? "pending"
                    : (Number(values.paymentReceived) || 0) >= (Number(values.totalFees) || 0)
                      ? "paid"
                      : "partial",
                pendingItem:
                  values.pendingItem === "Other" ? values.pendingOther.trim() : values.pendingItem,
                workflowStatus:
                  values.workflowStatus === "Other" ? values.statusOther.trim() : values.workflowStatus || null,
                currentStatus: values.currentStatus,
                appointmentDate: values.appointmentDate ? new Date(`${values.appointmentDate}T${values.appointmentTime || "00:00"}`).toISOString() : null,
                appointmentTime: values.appointmentTime || null,
                remarks: values.remarks || null,
                notes: values.remarks || null,
              });
            } finally {
              setBusy(false);
            }
          }}
          className="bg-navy-gradient text-primary-foreground"
        >
          {busy ? "Saving..." : "Save registration"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}


function EditCustomerDialog({
  customer,
  staff,
  onClose,
  onSaved,
  updateFn,
  addNoteFn,
  deleteNoteFn,
}: {
  customer: Customer;
  staff: Staff[];
  onClose: () => void;
  onSaved: () => void;
  updateFn: ReturnType<typeof useServerFn<typeof updateCustomer>>;
  addNoteFn: ReturnType<typeof useServerFn<typeof addInternalNote>>;
  deleteNoteFn: ReturnType<typeof useServerFn<typeof deleteInternalNote>>;
}) {
  const [status, setStatus] = useState<RegistrationStatus>(customer.current_status);
  const [apptDate, setApptDate] = useState(customer.appointment_date?.slice(0, 16) ?? "");
  const [apptLoc, setApptLoc] = useState(customer.appointment_location ?? "");
  const [payStatus, setPayStatus] = useState(customer.payment_status);
  const [assignedStaff, setAssignedStaff] = useState(customer.assigned_staff_id ?? "");
  const [agreementCharges, setAgreementCharges] = useState(String(customer.agreement_charges ?? ""));
  const [registrationCharges, setRegistrationCharges] = useState(String(customer.registration_charges ?? ""));
  const [serviceCharges, setServiceCharges] = useState(String(customer.service_charges ?? ""));
  const [otherCharges, setOtherCharges] = useState(String(customer.other_charges ?? ""));
  const [paymentReceived, setPaymentReceived] = useState(String(customer.payment_received ?? ""));
  const [paymentMethod, setPaymentMethod] = useState(customer.payment_method ?? "");
  const [sourceCommission, setSourceCommission] = useState(String((customer as any).source_commission ?? ""));
  const [commissionPaid, setCommissionPaid] = useState(String((customer as any).commission_paid ?? ""));
  const [notes, setNotes] = useState(customer.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [internalNotes, setInternalNotes] = useState<{ id: string; note_text: string; created_at: string }[]>([]);
  const [newNote, setNewNote] = useState("");

  const total =
    (Number(agreementCharges) || 0) +
    (Number(registrationCharges) || 0) +
    (Number(serviceCharges) || 0) +
    (Number(otherCharges) || 0);
  const balance = Math.max(0, total - (Number(paymentReceived) || 0));
  const commission = deriveCommission(sourceCommission, commissionPaid);

  useEffect(() => {
    loadNotes();
  }, []);

  async function loadNotes() {
    const { data } = await supabase
      .from("internal_notes")
      .select("id, note_text, created_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false });
    setInternalNotes(data ?? []);
  }

  async function save() {
    setBusy(true);
    try {
      let pdfPath = customer.agreement_pdf_path;
      if (file) {
        const path = `${customer.application_number}-${Date.now()}.pdf`;
        const { error } = await supabase.storage.from("agreements").upload(path, file, {
          contentType: "application/pdf",
          upsert: true,
        });
        if (error) throw error;
        pdfPath = path;
      }
      await updateFn({
        data: {
          id: customer.id,
          patch: {
            current_status: status,
            appointment_date: apptDate ? new Date(apptDate).toISOString() : null,
            appointment_location: apptLoc || null,
            payment_status: payStatus,
            assigned_staff_id: assignedStaff || null,
            agreement_charges: Number(agreementCharges) || 0,
            registration_charges: Number(registrationCharges) || 0,
            service_charges: Number(serviceCharges) || 0,
            other_charges: Number(otherCharges) || 0,
            total_amount: total,
            payment_received: Number(paymentReceived) || 0,
            balance_amount: balance,
            payment_method: paymentMethod || null,
            source_commission: Number(sourceCommission) || 0,
            commission_paid: Number(commissionPaid) || 0,
            notes: notes || null,
            agreement_pdf_path: pdfPath,
          },
        },
      });
      toast.success("Updated");
      onSaved();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Edit {customer.application_number} · {customer.customer_name}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Current Status">
            <Select value={status} onValueChange={(v: any) => setStatus(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_STEPS.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Assigned Staff">
            <Select value={assignedStaff || "none"} onValueChange={(v) => setAssignedStaff(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {staff.filter((s) => s.is_active).map((s) => <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Appointment Date & Time">
            <Input type="datetime-local" value={apptDate} onChange={(e) => setApptDate(e.target.value)} />
          </Field>
          <Field label="Appointment Location">
            <Input value={apptLoc} onChange={(e) => setApptLoc(e.target.value)} />
          </Field>
        </div>
        <div className="rounded-lg border bg-secondary/30 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Revenue (₹)</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Agreement"><Input type="number" value={agreementCharges} onChange={(e) => setAgreementCharges(e.target.value)} /></Field>
            <Field label="Registration"><Input type="number" value={registrationCharges} onChange={(e) => setRegistrationCharges(e.target.value)} /></Field>
            <Field label="Service"><Input type="number" value={serviceCharges} onChange={(e) => setServiceCharges(e.target.value)} /></Field>
            <Field label="Other"><Input type="number" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} /></Field>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Field label="Received"><Input type="number" value={paymentReceived} onChange={(e) => setPaymentReceived(e.target.value)} /></Field>
            <Field label="Method"><Input value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} /></Field>
            <Field label="Status">
              <Select value={payStatus} onValueChange={(v: any) => setPayStatus(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <p className="mt-2 text-sm">Total: <span className="font-semibold">{INR(total)}</span> · Balance: <span className={balance > 0 ? "text-destructive font-semibold" : "text-success font-semibold"}>{INR(balance)}</span></p>
        </div>
        <div className="rounded-lg border bg-secondary/30 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Source / agent commission (₹)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Source Commission">
              <Input type="number" value={sourceCommission} onChange={(e) => setSourceCommission(e.target.value)} />
            </Field>
            <Field label="Commission Paid">
              <Input type="number" value={commissionPaid} onChange={(e) => setCommissionPaid(e.target.value)} />
            </Field>
          </div>
          <p className="mt-2 text-sm">
            {commission.excess > 0 ? "Commission excess: " : "Commission pending: "}
            <span className={commission.excess > 0 ? "font-semibold text-primary" : commission.pending > 0 ? "font-semibold text-destructive" : "font-semibold text-success"}>
              {INR(commission.excess > 0 ? commission.excess : commission.pending)}
            </span>{" "}
            · Status: <span className="font-semibold">{commission.statusLabel}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Commission is tracked separately and never changes the customer balance.
          </p>
        </div>
        <Field label="Customer-visible notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Field label="Upload Agreement PDF">
          <div className="flex items-center gap-2">
            <Input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {customer.agreement_pdf_path && !file && (
              <span className="text-xs text-muted-foreground">
                <Upload className="mr-1 inline h-3 w-3" />
                Already uploaded
              </span>
            )}
          </div>
        </Field>

        <div className="rounded-lg border bg-secondary/30 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <StickyNote className="h-3 w-3" /> Internal notes (staff-only)
          </p>
          <div className="flex gap-2">
            <Input placeholder="Add a private note..." value={newNote} onChange={(e) => setNewNote(e.target.value)} />
            <Button
              size="sm"
              onClick={async () => {
                if (!newNote.trim()) return;
                try {
                  await addNoteFn({ data: { customerId: customer.id, text: newNote } });
                  setNewNote("");
                  await loadNotes();
                } catch (e: any) {
                  toast.error(e.message);
                }
              }}
            >
              Add
            </Button>
          </div>
          <div className="mt-2 space-y-1">
            {internalNotes.map((n) => (
              <div key={n.id} className="flex items-start justify-between rounded bg-card px-2 py-1.5 text-sm">
                <div>
                  <p>{n.note_text}</p>
                  <p className="text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString("en-IN")}</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await deleteNoteFn({ data: { id: n.id } });
                      await loadNotes();
                    } catch (e: any) {
                      toast.error(e.message);
                    }
                  }}
                >
                  <Trash2 className="h-3 w-3 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={save} disabled={busy} className="bg-navy-gradient text-primary-foreground">
          {busy ? "Saving..." : "Save changes"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function StaffFormDialog({ onSubmit }: { onSubmit: (values: any) => Promise<void> }) {
  const [values, setValues] = useState({
    fullName: "",
    designation: "Field Executive",
    mobileNumber: "",
    email: "",
    password: "",
    profilePhotoUrl: "",
  });
  const [busy, setBusy] = useState(false);

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Add Staff Member</DialogTitle></DialogHeader>
      <div className="grid gap-3">
        <Field label="Full Name"><Input value={values.fullName} onChange={(e) => setValues({ ...values, fullName: e.target.value })} /></Field>
        <Field label="Designation"><Input value={values.designation} onChange={(e) => setValues({ ...values, designation: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mobile"><Input value={values.mobileNumber} onChange={(e) => setValues({ ...values, mobileNumber: e.target.value })} /></Field>
          <Field label="Email (login)"><Input type="email" value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></Field>
        </div>
        <Field label="Password (minimum 4 characters)">
          <Input type="password" autoComplete="new-password" value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} />
        </Field>
        <Field label="Profile Photo URL (optional)">
          <Input value={values.profilePhotoUrl} onChange={(e) => setValues({ ...values, profilePhotoUrl: e.target.value })} />
        </Field>
      </div>
      <DialogFooter>
        <Button
          disabled={busy || !values.fullName || !values.email || !isPasswordLongEnough(values.password)}
          onClick={async () => {
            setBusy(true);
            await onSubmit({
              fullName: values.fullName,
              designation: values.designation,
              mobileNumber: values.mobileNumber,
              email: values.email,
              password: values.password,
              profilePhotoUrl: values.profilePhotoUrl || null,
            });
            setBusy(false);
          }}
          className="bg-navy-gradient text-primary-foreground"
        >
          {busy ? "Adding..." : "Add staff"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function StaffEditDialog({
  staff,
  onClose,
  onSaved,
  updateFn,
}: {
  staff: Staff;
  onClose: () => void;
  onSaved: () => void;
  updateFn: ReturnType<typeof useServerFn<typeof updateStaff>>;
}) {
  const [fullName, setFullName] = useState(staff.full_name);
  const [designation, setDesignation] = useState(staff.designation);
  const [mobile, setMobile] = useState(staff.mobile_number);
  const [photo, setPhoto] = useState(staff.profile_photo_url ?? "");
  const [active, setActive] = useState(staff.is_active);
  const [busy, setBusy] = useState(false);

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Edit {staff.full_name}</DialogTitle></DialogHeader>
      <div className="grid gap-3">
        <Field label="Full Name"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label="Designation"><Input value={designation} onChange={(e) => setDesignation(e.target.value)} /></Field>
        <Field label="Mobile"><Input value={mobile} onChange={(e) => setMobile(e.target.value)} /></Field>
        <Field label="Profile Photo URL"><Input value={photo} onChange={(e) => setPhoto(e.target.value)} /></Field>
        <div className="flex items-center gap-3 rounded-lg border p-3">
          <Switch checked={active} onCheckedChange={setActive} />
          <Label>Active</Label>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await updateFn({
                data: {
                  userId: staff.username ?? "",
                  patch: {
                    full_name: fullName,
                    designation,
                    mobile_number: mobile,
                    profile_photo_url: photo || null,
                    is_active: active,
                  },
                },
              });
              toast.success("User updated successfully.");
              onSaved();
            } catch (e: any) {
              toast.error(e.message);
            } finally {
              setBusy(false);
            }
          }}
          className="bg-navy-gradient text-primary-foreground"
        >
          {busy ? "Saving..." : "Save"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function StaffPasswordDialog({
  staff,
  onClose,
  resetFn,
}: {
  staff: Staff;
  onClose: () => void;
  resetFn: ReturnType<typeof useServerFn<typeof resetStaffPassword>>;
}) {
  const [pwd, setPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Reset password · {staff.full_name}</DialogTitle></DialogHeader>
      <Field label="New password (minimum 4 characters)">
        <Input type="password" autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)} />
      </Field>
      <Field label="Confirm new password">
        <Input type="password" autoComplete="new-password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          disabled={busy}
          onClick={async () => {
            if (!isPasswordLongEnough(pwd)) {
              toast.error(PASSWORD_MIN_LENGTH_ERROR);
              return;
            }
            if (!passwordsMatch(pwd, confirmPwd)) {
              toast.error("Passwords do not match.");
              return;
            }
            setBusy(true);
            try {
              await resetFn({ data: { id: staff.id, password: pwd, confirmPassword: confirmPwd } });
              toast.success("Password updated");
              onClose();
            } catch (e: any) {
              toast.error(e.message);
            } finally {
              setBusy(false);
            }
          }}
          className="bg-navy-gradient text-primary-foreground"
        >
          {busy ? "Saving..." : "Update password"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs uppercase tracking-wider text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
