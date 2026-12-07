# NeedWise V0.2.0 使用说明

NeedWise 是一个家庭日用品采购规划网页。源码直接使用 HTML、CSS 和普通 JavaScript；不需要 TypeScript 或 React。起始库存、18 个示例商品和价格是虚构数据。你可以添加自己的用品、条码和实际价格，记录保存在当前浏览器，无需注册。

[打开在线网页](https://cm1207557518-droid.github.io/COMM2754-NeedWise/?v=0.2.0#calendar) · [查看 GitHub 仓库](https://github.com/cm1207557518-droid/COMM2754-NeedWise)

## 从哪里开始

1. **My inventory**：添加或更新用品，设置单位、日均消耗和安全库存。Record use / purchase 可以记录使用、购买、丢弃或盘点修正。Stock history 保留日期和库存变化。删除用品后仍保留历史；单位创建后不能直接更换。
2. **Preferences**：设置家庭人数、月度预算上限、剩余规划预算、采购日和间隔。没有实际使用记录的用品会随人数调整初始估计；已有记录继续使用实际家庭消耗。品牌和成分排除是硬条件，偏好品牌和包装证据是软偏好。四项权重会归一化，全零时使用默认值。
3. **Consumption calendar**：切换日／周／月视图，点击日期看预计余量。Show planned refills 控制是否把计划补货纳入试算。旅行或访客情境在 Preferences 添加，倍率 0 表示暂停使用，1.5 表示多用 50%。
4. **Shopping plan**：选择 Lowest cost、Preference first 或 Minimal waste。可以换商品、改数量和日期、推迟、跳过及恢复建议。候选表可以按加权质量、包装价格、单位价格或额外库存排序，查看各指标贡献和排除原因。
5. **Confirm purchased**：记录你已经完成的购买，一次增加实际记录库存并扣减预算，不会替你下单。先核对实际库存；必要时记录盘点修正。每次任务只能确认一次。
6. **Product lookup**：使用摄像头、上传清晰条码图片，或手动输入代码。支持 EAN、UPC 和 QR。识别后查本地目录，未知条码可以手动补充商品；不会自动查询外部商品数据库。商品详情中的 Record this purchase 会预填数量和价格。
7. **Export calendar (.ics)**：下载当前有效采购任务，保留你修改的日期，再自行导入日历 App。打开网页时和运行期间会检查到期任务；关闭网页后不会发送后台推送。
8. **Preferences → Export JSON**：查看或备份全部本地记录。Delete my local data 会在确认后清空个人记录；Reset demo data 会恢复示例家庭。当前没有 JSON 导入界面。

## 怎样理解库存和预算

- **Last recorded** 是你实际填写或通过库存事件更新的记录，附有日期。
- **Estimated today / 日历余量** 是从记录日期推算的预测，不是传感器测量。计划补货没有确认前只影响试算。
- **Monthly budget limit** 限制当月已记录购买支出；月度统计只包含填写了金额的购买。
- **Remaining planning budget** 是这次规划剩余的额度。建议和购买会同时受到这两项限制；跨月重新计算月度支出，但不会擅自重置你设置的规划额度。
- Match / Conflict / Unknown 用来说明资料与当前偏好的关系，不是医疗、过敏或产品安全结论。未知资料不会被当作已满足硬约束。

## 多标签页一起使用

旧网页请刷新一次。系统保留旧版浏览器数据，并阻止旧页面覆盖新数据。空闲标签页会同步修改；正在填写的表单会保留草稿，并在其他页先保存后要求 Load latest data。确认加载之前不会用旧草稿覆盖新数据。

## 代码和本地运行

- `src/app.js`：页面交互、表单、保存、提醒和跨标签页刷新。
- `src/engine.js`：预测、偏好检查、候选评分和三种采购优化。
- `src/household.js`：库存事件、采购任务和预算规则。
- `src/*-view.js`、`src/views.js`、`src/ui.js`：各页面的 HTML 模板。
- `src/scanner.js`、`docs/vendor/`：本地条码识别和第三方许可证。
- `src/storage.js`：浏览器存储、旧记录迁移和同时编辑保护。
- `docs/`：GitHub Pages 实际发布的网页。

可以直接启动已整理好的网页：

    python3 -m http.server 8000 --directory docs

打开 http://localhost:8000。使用 HTTP 服务加载，不要直接双击 HTML 文件。

修改 `src/` 中的 JavaScript 后，执行 `npm run build` 将文件复制到发布目录并统一版本号，不涉及 TypeScript 编译。完整验证：

    npm ci
    npm test

本版本 97 项自动测试通过。浏览器检查了八个页面的手机宽度、日历切换、真实 QR 图片识别、扫码后记录购买和模式切换。摄像头生命周期使用模拟测试，未验证真实手机摄像头；没有把用户研究或预测误差评估写成已经完成。详细范围见 TEST-REPORT.md。
