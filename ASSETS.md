# 年度照片拼图 · 素材与第三方组件

如果你在离线包中打开本文件，可在[项目仓库查看带源码链接的版本](https://github.com/OsborneSun/annual-photo-collage/blob/main/ASSETS.md)。字体与解码器的许可全文也保存在网页源文件的 `licences` 区块。

## 示例照片

[风景拼图](assets/reference.png) 来自项目制作时提供的参考图。编辑器从中截取 61 个区域作为初始示例，截图也只展示这组风景图。该图片用于演示，仓库未为它另行授予转载或商用许可。

[动态拼图示例](docs/collage-motion.gif)和[导出窗口截图](docs/preview-motion.png)使用其中 10 张风景图。演示用的飘雪、流星和烟花由程序绘制，制成 3 张动态照片后，与另外 7 张静态照片一起导入网页并导出 GIF。

替换示例图时，请同时检查 [src/poster.js](src/poster.js) 里的 `samples()`。示例块的取景坐标对应当前底图，换用其他尺寸或构图时需要重新划分。

## 年份数字

几何粗体使用 [src/year.js](src/year.js) 中绘制的数字轮廓。其余八款由下列字体的 0 至 9 轮廓生成，保留各自的 SIL Open Font License 1.1 声明。

| 显示名称 | 来源字体 | 许可与署名 |
| --- | --- | --- |
| 典雅衬线 | Playfair Display Bold | [OFL](assets/fonts/editorial-OFL.txt) |
| 斜体衬线 | Lora SemiBold Italic | [OFL](assets/fonts/italic-OFL.txt) |
| 粗衬线 | Bitter Black | [OFL](assets/fonts/slab-OFL.txt) |
| 窄体黑体 | Bebas Neue | [OFL](assets/fonts/condensed-OFL.txt) |
| 圆润粗体 | Fredoka Bold | [OFL](assets/fonts/soft-OFL.txt) |
| 手写体 | Kalam Bold | [OFL](assets/fonts/hand-OFL.txt) |
| 古典衬线 | Cormorant Garamond SemiBold | [OFL](assets/fonts/garamond-OFL.txt) |
| 科技方体 | Orbitron Bold | [OFL](assets/fonts/tech-OFL.txt) |

轮廓保存在 [serifs.json](models/serifs.json) 和 [additional.json](models/additional.json) 中。[serifs.py](tools/serifs.py) 和 [additional.py](tools/additional.py) 记录了对应的 Fontsource 包版本与提取步骤。普通构建可直接使用现有轮廓。

## 自定义标题表情

表情优先使用本机的 [Apple Color Emoji](https://developer.apple.com/fonts/system-fonts/)，网页没有打包苹果字体。备用字库来自 Google 的 [Noto Color Emoji v2.051](https://github.com/googlefonts/noto-emoji/tree/v2.051/fonts)，保留全部字形、旗帜、组合规则和色彩表。以 fontTools 的 `woff2.compress` 将原文件 `Noto-COLRv1.ttf` 压缩为 [Noto-COLRv1.woff2](assets/fonts/Noto-COLRv1.woff2)，随网页嵌入 [SIL Open Font License 1.1 与署名](assets/fonts/emoji-OFL.txt)。浏览器无法显示 COLRv1 彩色字形时使用系统字体。

## 图标、媒体处理与扫码

| 组件 | 在项目中的用途 | 来源与声明 |
| --- | --- | --- |
| Lucide / Feather | 编辑器工具栏 SVG 图标 | [Lucide](https://github.com/lucide-icons/lucide) · [ISC 与 MIT 声明](assets/icons-LICENSE.txt) |
| mp4-muxer 5.2.2 | 把浏览器编码的 H.264 和可选 AAC 封装为 MP4 | [项目源码](https://github.com/Vanilagy/mp4-muxer) · [MIT 声明](assets/mp4-muxer-LICENSE.txt) |
| libheif-js 1.23.7 / libheif | 本地 HEIC、HEIF 静态图片解码 | [libheif-js 源码](https://github.com/catdad-experiments/libheif-js) · [libheif 源码](https://github.com/strukturag/libheif) · [封装库许可](assets/libheif-js-LICENSE.txt) · [底层库许可](assets/libheif-LICENSE.txt) |
| qrcode-terminal / QRCode | Windows 可选的局域网扫码工具 | [项目许可](assets/QRCode/LICENSE) · [二维码实现与署名](assets/QRCode/NOTICE.txt) |

[build.cjs](build.cjs) 把图标、数字轮廓、表情字体、图片解码器和 MP4 封装库的许可声明嵌入单文件网页。替换 HEIF 解码器时，用兼容构建替换 [assets/libheif-bundle.js](assets/libheif-bundle.js)，再运行 `node build.cjs`。扫码工具只在本地按需启动，不参与在线版的照片处理。

以上第三方许可分别适用于对应组件。项目自有代码采用 [MIT 许可证](https://github.com/OsborneSun/annual-photo-collage/blob/main/LICENSE)。示例照片不在 MIT 授权范围内，包括 `assets/reference.png` 中的照片及其在网页、截图和示例拼图中的副本或裁切版本。
