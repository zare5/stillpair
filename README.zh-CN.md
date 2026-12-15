# StillPair · 苹果实况照片配对检查

**照片改过名，还能找到对应的那段 MOV 吗？** StillPair 从 HEIC、JPEG 照片和视频里读取苹果的配对标识。它能跨文件夹找到另一半，也能发现同名却配错的文件。

**[直接打开中文版](https://zare5.github.io/stillpair/?lang=zh)** · [先看示例报告](https://zare5.github.io/stillpair/?lang=zh#demo) · [下载离线网页版](https://github.com/zare5/stillpair/releases/latest/download/stillpair.html) · [命令行](#命令行) · [English](README.md)

[![StillPair 中文界面。IMG_4812.HEIC 和 Sunset.MOV 虽然文件名不同，仍是一对。](docs/zh-home.png)](https://zare5.github.io/stillpair/?lang=zh)

[![测试与部署](https://github.com/zare5/stillpair/actions/workflows/ci.yml/badge.svg)](https://github.com/zare5/stillpair/actions/workflows/ci.yml) · [版本下载](https://github.com/zare5/stillpair/releases) · [MIT 许可证](LICENSE)

## 怎么检查一次导出

在 Mac 上[导出未修改的实况照片原片](https://support.apple.com/zh-cn/guide/photos/export-photos-videos-slideshows-and-memories-pht6e157c5f/mac)时，一张 Live Photo 会变成两个文件。把 iCloud 相册搬到电脑、NAS 或 Immich 后，光看文件名，很难确认每一对是否还在。

1. **准备原片。** 在 Mac 的“照片”里选“文件 → 导出 → 导出未修改的原片”。如果下载的是 ZIP，先解压。
2. **[打开网页](https://zare5.github.io/stillpair/?lang=zh)**，或下载 [`stillpair.html`](https://github.com/zare5/stillpair/releases/latest/download/stillpair.html) 后双击打开。拖入文件夹。照片和视频分开存放时，点“追加文件 → 选择文件夹”把另一处也加进来。
3. **点“需要核对”。** 展开一行可以看完整路径、标识和下一步建议。支持按文件名、路径和标识搜索。导出的 CSV 和 JSON 包含全部结果。

无需登录、安装软件或上传照片。网页只在本机读取文件片段，不会改动原件。离线版的代码、样式和插图都在一个 HTML 文件里。**完整报告含有文件路径和标识**，求助时建议用“导出 → 仅复制统计”。

## 仅看文件名容易错在哪

| 静态照片 | 动态视频 | 检查结果 |
| --- | --- | --- |
| `Coast/IMG_4812.HEIC` | `Videos/Sunset.MOV` | **配对成功**，改过名、移动过，标识仍然相同。 |
| `Trip/IMG_2068.JPG` | `Trip/IMG_2068.MOV` | **标识冲突**，两个文件同名，但标识不同，需要分别查找。 |

[![示例报告。第一组文件同名，但展开后能看到两边的配对标识不同。](docs/zh-report.png)](https://zare5.github.io/stillpair/?lang=zh#demo)

| 其他结果 | 怎么理解 |
| --- | --- |
| 缺少视频 / 缺少照片 | 在这次选中的文件里，没有找到相同标识的另一半。可以追加其他文件夹，或重新导出原片。 |
| 多个副本 | 同一标识下有多张照片或多个视频。可能是编辑版本，也可能是重复导出、重复选择。 |
| 仅同名 | 文件名对应，至少一方缺少标识，配对关系有待确认。 |
| 无标识 | 未读到受支持的配对标识，普通照片和视频也常常如此。 |
| 读取失败 | 文件无法访问、结构损坏、格式暂不支持，或超出元数据读取上限。 |

**请保留原件。** 匹配只说明标识一致，无法保证文件能播放、成功导回相册或备份完整。没配上也不代表文件一定丢了。StillPair 不会删除、改名、修复或合并文件。

## 命令行

下载 [`stillpair.mjs`](https://github.com/zare5/stillpair/releases/latest/download/stillpair.mjs)，用 **Node.js 22 或更新版本**运行。无需安装 npm 依赖、ExifTool 或视频解码器。

```sh
node stillpair.mjs "./iCloud 导出"
node stillpair.mjs --all "./照片" "./视频"
node stillpair.mjs --csv "./相册" > pairs.csv
node stillpair.mjs --json "./相册" > pairs.json
node stillpair.mjs --summary --check "./相册"
```

默认只列出需要核对的分组。`--summary` 输出不含文件名和标识的 JSON 统计。加上 `--check` 后，有待核对的分组时退出码为 `1`。其余正常扫描返回 `0`。参数、路径有误或没有找到支持的文件时返回 `2`。

[报告字段与配对规则（英文）](docs/matching.md) · [下载文件校验值](https://github.com/zare5/stillpair/releases/latest/download/SHA256SUMS)

## 判断依据与局限

- **HEIC、HEIF、JPG、JPEG** 读取 Exif 中的 [Apple MakerNote 第 17 号标签](https://exiftool.org/TagNames/Apple.html)（`0x0011`）。
- **MOV、MP4、M4V** 读取 [QuickTime 元数据表](https://exiftool.org/TagNames/QuickTime.html)中 `com.apple.quicktime.content.identifier` 对应的值。
- **跨文件夹匹配**优先用完整的 UUID。不会靠拍摄时间、视频时长或碰巧读到的第一个 UUID 猜测。

编辑、转码或经社交软件转发后，标识可能已经被去掉。当前只检查导出的文件，不连接云端账号，不读取 Apple 照片图库数据库，也不支持安卓单文件动态照片。查看完整元数据可以用 [ExifTool](https://exiftool.org/)。在 macOS 上用指定的照片和视频制作实况照片可以看 [makelive](https://github.com/RhetTbull/makelive)。

## 验证与构建

在[86 个公开样本的对照测试](docs/verification.md)中，StillPair 读出的 `ContentIdentifier` 与 ExifTool 一致，其中 62 个文件没有该标识。仓库内的自动测试使用合成元数据。

```sh
git clone https://github.com/zare5/stillpair.git
cd stillpair
npm test
npm ci --ignore-scripts
npm run build
npx playwright install chromium
npm run test:browser
```

两个独立文件会生成在 `dist/` 下。网页版和命令行版共用[解析器](src/metadata.mjs)与[配对规则](src/pairs.mjs)。[反馈问题](https://github.com/zare5/stillpair/issues/new/choose)时，可以用虚构的文件名、A 和 B 代替真实标识，请勿把私人照片或视频上传到公开讨论区。
