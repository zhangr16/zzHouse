# 泽铲图鉴小程序壳子

这是一个只包含 `web-view` 的微信小程序项目，用微信开发者工具直接导入本目录即可。

## 导入与预览

1. 打开微信开发者工具，选择「导入项目」。
2. 项目目录选择仓库里的 `miniprogram` 文件夹。
3. `project.config.json` 里默认填写的是测试号 AppID `wx814b4872b855bd20`，可以直接用于本机预览；正式上传时改成你的正式小程序 AppID。
4. 本地模拟器调试时，如果微信拦截业务域名，可在「详情 → 本地设置」中临时勾选「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」。真机和正式发布不能依赖这个开关。

## 正式发布前必须完成

- 使用正式小程序账号，且主体不能是个人类型，因为微信目前不支持个人主体使用 `web-view`。
- 在小程序后台「开发管理 → 开发设置 → 业务域名」添加：
  `webzz-productive-walrus-d0dmsp39cbd8d6.webapps.tcloudbase.com`
- 按微信要求把校验文件 `MP_verify_xxx.txt` 上传到 CloudBase 静态网站托管根目录，确认公网可访问后再保存域名。
- 确认 CloudBase 的 HTML 响应头不是 `Content-Disposition: attachment`，否则 web-view 可能把页面当附件处理。

## 修改页面地址

页面地址在 `pages/jcc/index.js` 的 `JCC_GUIDE_URL` 中修改。当前地址：

```text
https://webzz-productive-walrus-d0dmsp39cbd8d6.webapps.tcloudbase.com/jcc-guide/index.html?miniapp=1
```

`miniapp=1` 会让网站隐藏赞助入口，并保持页面内跳转的 web-view 模式。

网站内容后续更新只需要重新部署 CloudBase，不需要重新上传这个小程序壳子。
