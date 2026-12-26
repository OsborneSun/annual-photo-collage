# 年度照片拼图（Annual Photo Collage）

把一年的照片，按你想记住的顺序拼成一张海报。

**[在线制作 →](https://osbornesun.github.io/annual-photo-collage/)**　·　[下载离线版 ZIP](https://osbornesun.github.io/annual-photo-collage/annual-photo-collage.zip)　·　[使用说明](使用说明.md)

电脑和手机都能直接打开。无需登录，照片在浏览器里完成排版和导出，最多可放 **100 张**。

[![年度照片拼图编辑器，左侧是照片库，中间是跨年海报，右侧可调整画布与年份](docs/preview-editor.jpg)](https://osbornesun.github.io/annual-photo-collage/)

## 从第一张排到最后一张

1. **添加照片**　点「添加照片」或把照片拖进网页。第一次添加会替换整组示例。想按时间回顾，就按时间先后导入。
2. **选择画布**　手机壁纸可以用 9:16，电脑桌面可以用 16:9。还可选择 2:3、3:2、4:3 和 3:4。
3. **调整排版**　「错落」和「网格」都从左到右逐行排列。点「换一版」只改变分行和大小，保留照片顺序。切到「手动排版」可交换照片、拖动边框，也能单独调整取景。
4. **加上年份**　输入 2026，选择「跨年」，就能让「202」旁的 6 和 7 上下交接。也可以只留单年，或关掉年份。
5. **导出 JPG**　预览满意后，选择 1K、2K、4K 或 6K。手机上可按提示保存或长按图片。

> 编辑内容只保留在当前页面里。刷新、关闭或换设备前，请先把作品保存下来。

## 在手机上制作

| 添加照片 | 选画布和排版 | 切换年份字体 |
| :---: | :---: | :---: |
| [![手机上的年度拼图预览](docs/preview-mobile.jpg)](docs/preview-mobile.jpg) | [![手机画布比例面板](docs/preview-paper.jpg)](docs/preview-paper.jpg) | [![手机年份设置面板](docs/preview-year.jpg)](docs/preview-year.jpg) |

## 同一年，九种写法

从几何粗体、古典衬线到手写体，九款数字都内嵌在网页里。切换字体时字高保持一致，跨年尾数沿中线对称淡出。喜欢完整的白字，可以关掉「尾数淡出」，把不透明度调到 100%。

![九款白色年份在同一组风景照片上的效果](docs/preview-fonts.jpg)

## 常见问题

**相册里的实况照片能用吗？**

支持 JPG、JPEG、PNG、WebP、HEIC 和 HEIF 等格式。实况照片优先取静态主图，导出的是一张 JPG。MOV、MP4 的读取取决于浏览器的解码能力。[查看详细格式和分辨率](使用说明.md#格式和清晰度)

**照片会传到哪里？**

网页在设备上读取和绘制照片，不会将导入的照片或导出的作品发给 GitHub 或作者。在线版首次打开需要联网加载网页。

**没网也能做吗？**

可以。[下载离线版](https://osbornesun.github.io/annual-photo-collage/annual-photo-collage.zip) 后解压，双击 `年度照片拼图.html`。网页已内嵌示例照片、字体和解码器，可以单独复制使用。

## 构建与发布

安装 Node.js 18 或更高版本，在仓库根目录运行以下命令，无需安装构建依赖。

```sh
node build.cjs
node tests/layout.cjs
```

打开生成的 `index.html` 即可预览。修改界面和功能时请编辑 [src](src) 下的源文件。

| 模块 | 内容 |
| --- | --- |
| [editor.html](src/editor.html) · [app.css](src/app.css) · [editor.js](src/editor.js) | 编辑器界面、触控操作与撤销记录 |
| [media.js](src/media.js) | 照片解码、实况照片配对与缩略图 |
| [layout.js](src/layout.js) | 按行排版、保持顺序和「换一版」 |
| [year.js](src/year.js) | 数字轮廓、跨年进位和对称淡出 |
| [poster.js](src/poster.js) · [jpeg.js](src/jpeg.js) | 取景、预览和分块导出 |

[GitHub Pages 工作流](.github/workflows/pages.yml) 会在推送到 `main` 时自动构建，运行排版测试，发布网站和离线包。也可以在 **Actions** 页面手动运行。部署到自己的仓库时，在 **Settings → Pages** 中把发布来源设为 **GitHub Actions**，并更新文档和页面分享图片中的站点地址。

<details>
<summary>浏览器测试与截图</summary>

浏览器测试需要本机安装 Chrome、Playwright 和 Sharp。在仓库根目录执行以下命令可核对照片顺序、导出图像与年份效果，并刷新上方截图。

```sh
npm install --no-save --package-lock=false playwright sharp
node tests/variants.cjs
node tests/editor.cjs chrome
node tests/year.cjs --docs
node tests/screens.cjs --docs
```

</details>

## 素材与组件

第三方字体、图标和图片解码器保留各自的许可声明。具体来源与构建说明见 [ASSETS.md](ASSETS.md)。
