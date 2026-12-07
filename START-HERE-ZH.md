# NeedWise V0.1.3 使用说明

NeedWise 是一个家庭日用品采购规划原型，使用虚构商品和价格。数据保存在当前浏览器，不需要注册网站账号。

## 从哪里开始

在线网页：https://cm1207557518-droid.github.io/COMM2754-NeedWise/

代码仓库：https://github.com/cm1207557518-droid/COMM2754-NeedWise

主要操作顺序是：**检查库存 → 设置预算 → 查看采购计划**。

1. 在 Overview 点击某类用品的 Update，或进入 My inventory，填写当前库存和每日消耗量，再保存。
2. 在 Preferences 设置剩余预算、规划天数和偏好。三条滑块可调整推荐权重，修改后需要点击保存。
3. 在 Shopping plan 查看推荐数量、金额和日期。Confirm purchased 用来记录已经完成的购买，会增加库存并扣减预算，不会替你下单。
4. 在 Product lookup 输入 DEMO-05 等演示编号，查看商品详情。Inspect 按钮也能直接查看示例商品。
5. Export calendar (.ics) 可下载日历文件，需要自行导入日历 App。网站不会在后台发送通知。
6. Preferences → Export JSON 可导出数据备份；当前没有 JSON 导入界面。

库存需要手动更新，不会随时间自动扣减。商品和价格都是演示数据。

## 多个标签页一起使用

旧版本页面请先刷新一次。新版本会保留已有的浏览器数据，并阻止旧页面继续覆盖新数据。

空闲页面会同步其他标签页保存的修改；重新回到页面时也会检查更新。如果你正在填写表单，另一页保存了新数据，当前草稿会保留，并显示 Load latest data。此时不能直接保存旧草稿；点击加载按钮会先确认是否用最新数据替换未保存的输入。你可以取消确认，继续查看当前草稿。

## 项目文件

- `src/app.ts`：按钮、表单、保存和页面切换。
- `src/views.ts`：七个页面的 HTML 模板。
- `src/storage.ts`：本地存储和同时编辑保护。
- `docs/`：可以直接发布到 GitHub Pages 的网页文件。
- `docs/images/`：家庭用品插图及图片说明。
- `tests/`：算法、存储和交互回归测试。
- `build.mjs`：编译 TypeScript，并给网页文件添加发布版本。

## 本地开发

安装 Node.js 20 或更高版本，在项目目录执行：

    npm ci
    npm test

只编译可以运行 `npm run build`。本地查看网页：

    python3 -m http.server 8000 --directory docs

然后打开 http://localhost:8000。请使用 HTTP 服务加载，不要直接双击 HTML 文件。

修改源码后要重新编译，并将更新后的 `docs/` 一起提交。现有 GitHub Pages 配置使用 main 分支的 /docs 目录。部署完成后，About & methodology 应显示 Version 0.1.3。

## 本次验证

TypeScript 编译通过，47 项自动测试通过。浏览器检查了双标签页保护、卡片编辑、滑块反馈、商品查询和展开说明，并检查了 375px、320px 宽度下七个页面的布局。具体范围见 TEST-REPORT.md。

原生手机设备和实际日历 App 导入没有在本次验证。课程所需的阅读材料、个人反思和 AI 协助说明仍需结合课程要求完成。
