// 本地开发/模拟器 API 地址（与 API server 默认端口 4311 对齐）。
// 真机需配置 HTTPS 合法域名并在开发者工具/微信后台放行；touristappid 仅本地模拟器开发，不代表真实登录验收。
// AppSecret 只允许在受控服务端配置，不得写入小程序包、仓库或日志。
module.exports = {
  apiBase: 'http://127.0.0.1:4311/api/v1',
};
