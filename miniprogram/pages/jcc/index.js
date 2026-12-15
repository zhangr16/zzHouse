const JCC_GUIDE_URL =
  "https://webzz-productive-walrus-d0dmsp39cbd8d6.webapps.tcloudbase.com/jcc-guide/index.html?miniapp=1";

Page({
  data: {
    url: JCC_GUIDE_URL,
  },
  handleWebViewError() {
    wx.showToast({
      title: "页面加载失败，请检查业务域名配置",
      icon: "none",
      duration: 2800,
    });
  },
});
