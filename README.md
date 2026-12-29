# 年度照片拼图（Annual Photo Collage）

「这居然是今年拍的？」

每到年底翻相册，总有那么几张照片让我忍不住这么想。

于是我做了这个小工具，想把这一年喜欢的照片都放在一起。旅行时看到的风景，和朋友吃的一顿饭，还有某天下班路上随手拍的晚霞，都能在这张拼图里占个位置。

**[在线制作 →](https://osbornesun.github.io/annual-photo-collage/)**　·　[动态拼图](#动态拼图)　·　[看看成品](#拼图成品展示)　·　[下载离线版 ZIP](https://osbornesun.github.io/annual-photo-collage/annual-photo-collage.zip)　·　[使用说明](docs/使用说明.md)

电脑和手机都能用，无需登录。照片只在你的设备上处理。

[![年度照片拼图编辑器，左侧是照片库，中间是跨年海报，右侧可调整画布与年份](docs/preview-editor.jpg)](https://osbornesun.github.io/annual-photo-collage/)

## 可以做些什么

- **从年初一路看到年末**　横着拍的、竖着拍的都可以放进来，一张拼图最多容纳 **100 张照片**。网页会照着照片库的顺序，从左到右一行行排下去。
- **给喜欢的照片多留点位置**　拖动蓝色边框，把那张大合照放大一点。要是有人刚好被裁掉了，点开照片，试试「完整显示」。
- **让实况照片动起来**　普通照片、实况照片和动图可以一起排版。导出动态照片或 MP4 时，还能留下当时的声音。
- **给拼图写个标题**　点画布上的年份，换成「又出发了 ✈️」或自己喜欢的一句话。默认使用衬线字体，点「更多」可以挑选 Emoji，也能直接粘贴。

## 制作属于你的年度拼图

1. **选照片**　点「添加照片」，或从电脑上直接拖进来。第一次添加会替换整组示例。想按时间回顾，记得先按拍摄时间排好再导入。
2. **选画布**　手机锁屏试试 9:16，电脑桌面可以选 16:9。也有 2:3、3:2、4:3 和 3:4 可选。
3. **试试不同的排法**　选「错落」或「网格」，再点几次「换一版」，看看哪种布局最合适。想交换两张照片或调整大小，切到「手动排版」就好。
4. **写上标题**　在自动排版下点画布上的年份，或在「文字样式」里选「自定义文字」。手机点底部「文字」。可以写中英文、按回车换行和调整字形。选「跨年」时，2026 和 2027 的尾数上下排列，选「单年」即可只显示 2026。
5. **保存作品**　点「预览」检查封面，再点「导出拼图」。全是静态照片时，直接保存 1K、2K、4K 或 6K JPG。有动态素材时，还可生成动态照片、MP4 或循环 GIF。

> 网页不会自动保存草稿。刷新、关闭页面或换设备前，记得先导出拼图。

## 动态拼图

把实况照片、动图和普通照片一起添加，网页会自动识别。**封面用每张照片原来的静态主图拼成**。播放时，只有动态照片所在的格子会动，片段结束后回到各自的主图。普通照片始终静止。

<table>
  <tr>
    <td width="50%" align="center"><a href="docs/collage-motion.gif"><img src="docs/collage-motion.gif" width="100%" alt="这一年，雪山飘雪、流星划过夜空、城市上空绽放烟花，另外七张照片保持静止"></a></td>
    <td width="50%" align="center"><a href="docs/preview-motion.png"><img src="docs/preview-motion.png" width="100%" alt="导出动态照片，勾选保留原声，选择混合全部原声和 4K 封面"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>循环 GIF</strong><br>3 张动态，7 张静态，无声播放。</td>
    <td align="center"><strong>动态照片导出设置</strong><br>选择封面清晰度和想留下的声音。</td>
  </tr>
</table>

点「导出拼图」，按用途选择格式。**默认静音**。如果想留下现场的声音，勾选「保留原声」，可以混合全部原声，也可以只选一张照片的声音。

| 想怎么用 | 选择格式 | 导出效果 |
| --- | --- | --- |
| 在支持动态照片的相册里播放 | 动态照片 | 一个 `_MP.jpg` 文件，包含 1K 至 6K 封面和最长 3.2 秒的视频，可带原声 |
| 把带声音的拼图发给朋友 | MP4 | 每段最多取开头 10 秒，可带原声 |
| 在聊天里循环播放 | GIF | 每段最多取开头 10 秒，无声循环 |
| 做壁纸或打印 | 静态 JPG | 只保留静态主图拼成的封面，最高 6K |

用 iPhone 拍的实况照片，请同时选中同名主图和视频，例如 `IMG_0123.HEIC` 和 `IMG_0123.MOV`。华为等设备拍的单文件动态照片可以直接添加。[查看导入、预览和保存步骤](docs/使用说明.md#导出动态拼图)

## 在手机上制作

打开[在线版](https://osbornesun.github.io/annual-photo-collage/)，用屏幕下方的工具栏就能添加照片、调整画布和切换字体。

| 添加照片 | 选择画布和排版 | 切换年份字体 |
| :---: | :---: | :---: |
| [![手机上的年度拼图预览](docs/preview-mobile.jpg)](docs/preview-mobile.jpg) | [![手机画布比例面板](docs/preview-paper.jpg)](docs/preview-paper.jpg) | [![手机年份设置面板](docs/preview-year.jpg)](docs/preview-year.jpg) |

## 给这一年选一种喜欢的字体

同一组照片，换个字体就有了不同的感觉。下面是九款字体放在同一张拼图上的样子。

![九款白色年份在同一组风景照片上的效果](docs/preview-fonts.jpg)

跨年时，两个尾数分别向上、向下渐渐淡去。喜欢纯白实心字，可以关掉「尾数淡出」，再把不透明度调到 100%。

选择「自定义文字」可以输入多行标题，切换衬线、黑体、宋体或楷体。Emoji 优先使用设备自带的 Apple Color Emoji，网页也内嵌了 Noto Color Emoji 供离线使用。[查看文字与表情设置](docs/使用说明.md#自定义文字)

## 拼图成品展示

这四张拼图都用网页自带的风景照片制作。点开图片可以查看导出的 2K 原图。

<table>
  <tr>
    <td width="43.5%" align="center"><a href="docs/collage-phone.jpg"><img src="docs/collage-phone.jpg" width="100%" alt="手机锁屏，54 张风景照与 2026 到 2027 的跨年数字"></a></td>
    <td width="56.5%" align="center"><a href="docs/collage-wall.jpg"><img src="docs/collage-wall.jpg" width="100%" alt="年度照片墙，24 张照片从暖色的日出排到深蓝的星空"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>手机锁屏 · 9:16</strong><br>下移年份，留出时钟的位置。</td>
    <td align="center"><strong>照片墙 · 3:4</strong><br>按颜色从晨光排到星空。</td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" align="center"><a href="docs/collage-mountains.jpg"><img src="docs/collage-mountains.jpg" width="100%" alt="山野风光桌面壁纸，25 张风景照搭配典雅衬线体"></a></td>
    <td width="50%" align="center"><a href="docs/collage-city.jpg"><img src="docs/collage-city.jpg" width="100%" alt="城市夜景桌面壁纸，15 张照片搭配白色手写年份"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>山野之间 · 16:9</strong><br>错落排版，配上典雅衬线体。</td>
    <td align="center"><strong>城市入夜 · 16:9</strong><br>把灯火排成网格，手写 2026。</td>
  </tr>
</table>

## 关于你的照片

从选照片、调整位置到导出，整个过程都在你的浏览器里完成。网页不会把你选的照片或做好的拼图上传到 GitHub，也不会发给我。

## 常见问题

**换一版会打乱照片顺序吗？**

不会。「换一版」只调整每行的张数和照片大小，前后顺序照旧。更喜欢刚才那版，点一下「撤销」就能回去。

**为什么保存后只看到一张静态照片？**

请在生成后的预览窗口点「保存动态照片」，保留完整的 `_MP.jpg` 文件。部分相册只显示封面，聊天软件转发时也可能去掉视频。可以把保存的原文件重新导入网页，看看照片库里有没有「实况」标记。想让朋友直接播放，点「另存为 MP4 视频」即可。

**没网也能做吗？**

可以。提前[下载离线版](https://osbornesun.github.io/annual-photo-collage/annual-photo-collage.zip)，解压后双击 `年度照片拼图.html`。示例照片和九款字体都在这个文件里，单独复制到另一台电脑上也能用。

## 格式和分辨率

支持 JPG、JPEG、PNG、WebP、HEIC、HEIF、实况照片、GIF、动态 WebP、APNG 和浏览器可解码的视频。单独添加视频时取首帧作封面。导出的单文件动态照片与苹果相册的 Live Photo 格式不同。[查看各格式的处理方式](docs/使用说明.md#格式和清晰度)

下表为静态 JPG 和动态照片的封面尺寸。

| 导出档位 | 长边像素 | 手机锁屏 9:16 | 电脑桌面 16:9 |
| --- | ---: | ---: | ---: |
| 1K | 1024 | 576 × 1024 | 1024 × 576 |
| 2K | 2048 | 1152 × 2048 | 2048 × 1152 |
| 4K | 4096 | 2304 × 4096 | 4096 × 2304 |
| 6K | 6144 | 3456 × 6144 | 6144 × 3456 |

所有画布都可以导出 JPG。手机上一次处理很多大图时，可以分批添加，先试试 2K 或 4K。

## 本地构建

直接使用可以打开[在线版](https://osbornesun.github.io/annual-photo-collage/)，也可以[下载离线版](https://osbornesun.github.io/annual-photo-collage/annual-photo-collage.zip)。如果想修改网页，先下载仓库源码并安装 Node.js 20 或更高版本，在仓库根目录运行以下命令。

```sh
node build.cjs
```

构建无需安装 npm 依赖。用浏览器打开生成的 `index.html`，就能在本地预览。运行 `npm run export` 会把独立网页、使用说明和素材清单放进 `work/offline/`。

页面模板、样式和交互代码在 [src](src)，示例照片、图标和解码器在 [assets](assets)，年份数字的矢量轮廓在 [models](models)。[docs](docs) 收录了使用说明、界面截图和拼图成品，[tools](tools) 提供导出、扫码和测试工具。

## 部署到 GitHub Pages

仓库带有[自动发布工作流](.github/workflows/pages.yml)。在自己的仓库中，打开 **Settings → Pages**，将发布来源设为 **GitHub Actions**。每次推送到 `main`，工作流都会从源码生成网页和离线包。也可以在 **Actions** 页面手动运行。

<details>
<summary>开发与测试</summary>

```sh
npm ci
npx playwright install chromium
npm run verify
```

测试覆盖自动排版、照片顺序、切换画幅、年份字体、自定义文字和 JPG 导出。电脑上已有 Chrome 或 Edge 时，可将环境变量 `COLLAGE_BROWSER` 设为 `chrome` 或 `msedge`，跳过 Chromium 下载。

在支持 H.264 和 AAC 编码的 Chrome 中运行 `npm run verify:motion`，可用合成素材核对动态识别、原图封面、视频首尾、静态区域、音轨开关和取消导出。

在可信的家庭网络里运行 `npm run phone`，可以用手机扫码打开电脑上构建的网页。详情见[使用说明](docs/使用说明.md#在手机上打开)。

</details>

## 素材与第三方组件

网页内嵌了所用字体、图标、图片解码器和 MP4 封装库的许可声明。示例照片和各组件的来源见[素材与组件清单](ASSETS.md)。

## 写在最后

> 有些照片，拍完就一直躺在相册里。等到年底再翻出来，看见一张餐桌、一段山路，连那天和谁在一起、聊了些什么，也慢慢想起来了。
>
> 希望这张拼图，也能帮你留住属于自己的这一年。

**一张照片记录一个瞬间，一张拼图收藏一整年。**
