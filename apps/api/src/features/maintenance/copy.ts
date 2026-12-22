export const maintenanceErrors = {
  busy: '已有维护操作正在进行，请等待完成后再试',
  unavailable: '备份功能还没设置好，请联系维护人员。',
  identity: '备份来源与当前系统使用的数据不一致。已停止备份，请联系系统维护人员核对。',
  interrupted: '服务中断，任务未完成；已有记录和文件保留，请重新发起备份',
  dump: '数据库备份失败或超时，未发布备份文件，请检查数据库和磁盘后重试',
  failed: '备份未完成，暂无文件可下载。请联系维护人员检查后重试。',
  disk: '磁盘剩余空间不足，已拒绝备份',
  file: '备份文件缺失或归属不符，已拒绝操作',
  corrupt: '备份文件大小或内容与备份时的记录不符，已停止下载。请联系维护人员核查。',
  database: '数据库连接异常，暂时无法检查登录状态',
  retention: '备份清理未完成，记录已保留，请重试',
  tooMany: '备份文件过多，已停止清理。请联系维护人员核对要保留的备份。',
} as const;

export const maintenanceHealthText = {
  databaseSource: '数据库连接探测',
  databaseFailed: '数据库连接失败',
  diskSource: '备份目录所在磁盘',
  diskMissing: '尚未配置备份目录',
  diskLow: '磁盘剩余空间不足',
  diskFailed: '无法读取磁盘剩余空间',
  backupSource: '备份任务记录',
  backupEmpty: '从未备份',
  backupFailed: '无法读取最近备份记录',
  httpSource: '近24小时请求统计',
  httpUnsupported: '暂时无法统计近24小时的系统访问情况。',
  scheduleFailed: '最近自动备份调度失败，请检查备份任务',
  scheduleInterrupted: '自动备份调度被服务中断',
} as const;

export const schedulerText = {
  operator: '无法唯一确定自动备份操作账户，请检查账户配置',
  busy: '备份或清理正在进行，本次自动备份已跳过，不会排队补做。',
  startup: '启动时超过24小时没有成功备份',
  daily: '每日北京时间03:00到期备份',
  failed: '自动备份未能按计划执行，请联系维护人员检查系统备份设置。',
  interrupted: '服务中断，自动备份未完成',
} as const;
