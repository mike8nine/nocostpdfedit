# 批量遮盖截图敏感内容

https://nocostpdfedit.com/zh/redact-screenshots

一次在多张截图中遮盖侧边栏、姓名或密钥。逐张核对局部预览，并在浏览器中下载干净的 PNG 副本。

最多 40 张静态 PNG 或 JPEG 图像 · 单文件 32 MiB，最多 32 个遮罩。不支持动图。 仅支持静态 PNG 和 JPEG。动态 PNG、GIF、WebP 和损坏文件会被排除。请保留原图。

## 使用方法

- 添加或粘贴截图，绘制不透明遮罩或可选裁剪，并将遮罩应用到所选的同尺寸图像。
- 仅为所选图像补全缺少的遮罩。单图已有微调会保留。
- 仅更改所选的同尺寸且未裁剪的图像。已跳过的图像保持原样。
- 对照检查局部放大图和全图。发现错位的侧边栏，逐张微调或跳过无需导出的截图。
- 逐一对比局部图和全图。即使尺寸完全相同，侧边栏或菜单位置也可能不同。
- 图像尺寸不同。请重绘或移除受影响的遮罩。
- 生成去除元数据并覆写遮罩区 RGB 与透明通道的新 PNG 副本。重新验证后可单张或打包 ZIP 下载。
- 我已检查截图，同意生成去除元数据且物理移除裁切像素的干净 PNG 副本。
- 请检查干净副本中所有可见区域。自动检查无法发现未遮罩的私密信息。

## 使用 AI 助手

- 可访问浏览器或屏幕的助手可能看到隐私信息。请先使用示例，在关闭助手访问权限后再用新标签页打开个人文件。
- 可选工具仅共享不透明图像 ID、尺寸、遮罩 ID 和验证结果。助手可建议将遮罩重复到同尺寸 ID。图像像素、剪贴板、文件名和下载均由您掌控。
- 将 M1 重复到 S2、S3、S4（均为 1280×720）。检查时注意 S3 的侧边栏更宽；S5 为 1440×810，需单独遮罩。

## 验证副本

- 已重新验证图像 · 5。已验证遮罩 · 5。 (试用示例)
- 已核验输出尺寸（裁切区域已物理移除）
- 已清除 PNG 元数据块（EXIF、文本、时间戳）
- 已核验遮罩区 RGB 与 Alpha 均为纯黑不透明
- 请检查干净副本中所有可见区域。自动检查无法发现未遮罩的私密信息。

## 工具定义

get_screenshot_job · preview_repeat_mask · get_screenshot_review_status · preview_redacted_screenshots · get_screenshot_verification_report · cancel_screenshot_redaction

https://nocostpdfedit.com/tools.json

试用示例 – https://nocostpdfedit.com/zh/redact-screenshots?demo=1
