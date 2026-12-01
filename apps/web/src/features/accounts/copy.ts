import { ACCOUNT_POLICY, AUTH_POLICY, accountRoleLabels, type AccountRole } from '@wms/contracts';

/**
 * 基础多用户（041）账号页签文案。角色只用契约里的「管理员 / 仓管员」，
 * 页面不出现 admin/operator 原值，也不出现密码、摘要或令牌。
 */
export const accountCopy = {
  tab: '账号',
  description:
    '账号只有管理员与仓管员两种角色。管理员可以新建账号、停用或启用、重置密码与调整角色；仓管员只做出入库作业、库存查询与盘点，不能撤销、更正、改基础资料、关账或管理账号。',
  listHint: (count: number) => `共 ${count} 个账号`,
  refresh: '刷新',
  retry: '重试',
  loading: '正在读取账号',
  empty: '暂无账号',
  create: '新建账号',
  createTitle: '新建账号',
  resetTitle: (username: string) => `重置 ${username} 的密码`,
  columns: {
    username: '用户名',
    displayName: '姓名',
    role: '角色',
    status: '状态',
    lastLogin: '最近登录',
    actions: '操作',
  },
  enabled: '启用',
  disabled: '停用',
  enable: '启用',
  disable: '停用',
  reset: '重置密码',
  changeRole: '调整角色',
  self: '当前登录',
  dash: '—',
  neverLoggedIn: '从未登录',
  confirmDisable: (username: string) => `停用 ${username}？停用后该账号立即退出登录，且不能再登录。`,
  confirmDisableOk: '确认停用',
  disabledDone: (username: string) => `${username} 已停用，该账号的登录已失效`,
  enabledDone: (username: string) => `${username} 已启用，请让对方重新登录`,
  confirmRole: (username: string, role: AccountRole) => `把 ${username} 的角色改为${accountRoleLabels[role]}？`,
  roleDetail: '角色调整后，对方需要重新登录，页面入口才会按新角色生效。',
  confirmRoleOk: '确认调整',
  roleDone: (username: string, role: AccountRole) => `${username} 的角色已改为${accountRoleLabels[role]}`,
  cancel: '取消',
  roleOptions: (Object.keys(accountRoleLabels) as AccountRole[]).map((value) => ({
    value,
    label: accountRoleLabels[value],
  })),
  form: {
    section: '账号信息',
    username: '用户名',
    usernameHint: '2–32 位，以字母或数字开头，可含字母、数字、下划线、点或短横线',
    displayName: '姓名',
    displayNameHint: '可选，用于列表显示',
    password: '初始密码',
    passwordHint: '12–72 字节，且同时包含英文字母和数字',
    confirmPassword: '确认密码',
    mismatch: '两次输入的密码不一致',
    role: '角色',
    roleHint: '默认「仓管员」；管理员同样可以管理账号与关账',
    required: '请填写此项',
    submit: '创建账号',
    created: (username: string) => `已创建账号 ${username}`,
  },
  resetForm: {
    intro: '重置后，该账号在网页端、扫码枪与小程序上的登录都会失效，需要用新密码重新登录。',
    password: '新密码',
    passwordHint: '12–72 字节，且同时包含英文字母和数字',
    confirmPassword: '确认新密码',
    mismatch: '两次输入的密码不一致',
    required: '请填写此项',
    submit: '确认重置',
    done: (username: string) => `${username} 的密码已重置，旧登录已失效`,
  },
  forbiddenTitle: '只有管理员可以管理账号',
  forbiddenHint: '账号管理仅限管理员；仓管员可以继续做出入库作业、库存查询与盘点。',
  maintenanceForbiddenTitle: '只有管理员可以进入系统维护',
  maintenanceForbiddenHint:
    '系统维护里的备份恢复、关账与账号管理仅限管理员；仓管员可以继续做出入库作业、库存查询与盘点。',
} as const;

export const ACCOUNT_UI = {
  usernameMaxLength: ACCOUNT_POLICY.usernameMaxLength,
  usernameMinLength: ACCOUNT_POLICY.usernameMinLength,
  passwordMinBytes: AUTH_POLICY.passwordMinBytes,
  passwordMaxBytes: AUTH_POLICY.passwordMaxBytes,
  drawerSize: 'min(520px,100%)',
} as const;
