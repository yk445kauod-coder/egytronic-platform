// Status, role and permission vocabulary shared by the console views.

export const STAGES = [
  ["new", "جديد"],
  ["contacted", "تم التواصل"],
  ["qualified", "مؤهّل"],
  ["proposal", "عرض سعر"],
  ["won", "تم التعاقد"],
  ["lost", "مفقود"],
];
export const STAGE_LABEL = Object.fromEntries(STAGES);
export const OPEN_STAGES = ["new", "contacted", "qualified", "proposal"];
export const CLIENT_STATUS = { lead: "محتمل", active: "نشط", paused: "متوقف", done: "منتهٍ" };
export const ROLES = { owner: "مالك", manager: "مدير", member: "عضو", contractor: "متعاقد" };
export const TASK_LABEL = { todo: "قيد الانتظار", doing: "قيد التنفيذ", done: "مكتملة" };
export const PRIORITY_LABEL = { 1: "عالية", 2: "متوسطة", 3: "منخفضة" };
export const SOURCE_LABEL = { manual: "إدخال يدوي", console: "لوحة التحكم", website: "الموقع", contact: "نموذج التواصل", agent: "وكيل" };
export const INVOICE_STATUS_LABEL = { draft: "مسودة", sent: "مُرسلة", partial: "مدفوعة جزئيًا", paid: "مدفوعة", void: "ملغاة" };
export const INVOICE_TONE = { draft: "", sent: "ops-chip--gold", partial: "ops-chip--gold", paid: "ops-chip--mint", void: "ops-chip--danger" };
export const PAYMENT_METHOD_LABEL = { cash: "كاش", bank: "تحويل بنكي", wallet: "محفظة", instapay: "إنستا باي", other: "أخرى" };
export const PERMISSION_LABELS = {
  "tasks.all": "كل المهام (عرض وتعديل مهام الجميع)",
  "tasks.manage": "إدارة مهامه هو",
  "inquiries.view": "عرض الطلبات",
  "inquiries.manage": "إدارة الطلبات والمراحل",
  "clients.view": "عرض العملاء",
  "clients.manage": "إدارة العملاء",
  "projects.view": "عرض المشاريع",
  "projects.manage": "إدارة المشاريع",
  "finance.view": "رؤية الأرقام المالية",
  "team.manage": "إدارة الفريق والصلاحيات وكلمات المرور",
  "channels.manage": "قنواته ومحادثاته",
  "channels.post": "الكتابة في كل القنوات",
  "code.view": "عرض المستودعات والملفات من GitHub",
  "code.manage": "تعديل الملفات وعمل كوميتات",
  "agents.manage": "إدارة مفاتيح الوكلاء",
  "settings.manage": "إعدادات الحساب",
};
export const ROLE_DEFAULTS = {
  owner: Object.keys(PERMISSION_LABELS),
  manager: Object.keys(PERMISSION_LABELS).filter((p) => !["settings.manage", "agents.manage"].includes(p)),
  member: ["tasks.manage", "inquiries.view", "clients.view", "projects.view", "channels.manage", "code.view"],
  contractor: ["tasks.manage", "projects.view", "channels.manage", "code.view"],
};
