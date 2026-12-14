# NeedWise 家庭采买助手

NeedWise 根据家里还剩多少、每天大约用多少和这次能花多少钱，建议哪些日用品需要补货。你可以换商品、改数量或推迟购买。确认买到以后，库存和预算才会更新。

## 在电脑上打开

在项目目录运行以下命令，打开 [http://localhost:8000](http://localhost:8000)。

```sh
python3 -m http.server 8000 --directory docs
```

也可以在 VS Code 里用 Live Server 打开 `docs/index.html`。页面会读取同目录下的模板和 JavaScript 模块，需要通过本地网页服务打开。修改文件后刷新浏览器即可。

## 试一次采买

1. 在 **Household preferences** 设置家庭人数、预算和商品偏好。
2. 在 **Check your stock** 找到牙膏，点 **Update**。如果知道准确余量，展开 **I know the exact amount** 填入数值。
3. 在 **Shop** 选购物日期，检查需要核对的库存，生成清单。打开商品比较，看看换一种包装后总价会怎么变。
4. 记录实际购买结果，在 **Refill calendar** 查看后续用量和补货日期。

首页也可以试试 **Keep it under £10**。助手会根据这份家庭记录预览新预算下的清单，保存前可以取消。

## 从哪里读代码

网页需要的文件都在 `docs/`，界面用 HTML 和 CSS 编写，交互与计算使用原生 JavaScript。

| 想看什么 | 相关文件 |
| --- | --- |
| 页面入口和侧边栏 | [index.html](docs/index.html) 和 [app.js](docs/js/app.js) |
| 页面结构和配色 | [html](docs/html) 和 [css](docs/css) |
| 显示库存、响应按钮 | [inventory-view.js](docs/js/views/inventory-view.js) 和 [inventory-ui.js](docs/js/events/inventory-ui.js) |
| 读取并检查表单 | [forms.js](docs/js/forms.js) |
| 估计用量、计算缺口、挑选组合 | [engine.js](docs/js/engine.js) |
| 保存购物进度和本地记录 | [mission.js](docs/js/mission.js) 和 [storage.js](docs/js/storage.js) |

想了解推荐是怎么算出来的，可以先读 `predict()`，再读 `optimise()`。例如家里有 35 ml 牙膏，每天用 3 ml，如果未来 14 天都在家，安全库存设为 0，就还差 7 ml。程序会比较能补足缺口的整包装商品，再把其他用品放进来，选择预算内得分最高的组合。金额统一用便士计算。

## 数据与素材

- 首次打开时使用示例商品和价格。家庭记录保存在当前浏览器的 IndexedDB 中。不同设备之间不会自动同步，网站也不会代为下单。
- [购物助手](docs/js/assistant.js)用本地规则识别常见问题并调用购物计算逻辑，未连接云端大语言模型。
- [扫码](docs/js/scanner.js)使用 [zxing-wasm 3.1.8](https://github.com/Sec-ant/zxing-wasm)。[小票识别](docs/js/capture.js)使用 [Tesseract.js 6.0.1](https://github.com/naptha/tesseract.js)、Tesseract.js-core 6.0.0 和中英文识别模型。识别在浏览器内完成，记录前请核对结果。插件、模型和许可证保留在 [vendor](docs/vendor)。
- 选择查询公共商品资料时，网页会向 Open Beauty Facts 或 Open Products Facts 发送条码。商品单价仍需用户核对。
- 首页购物篮插图由 AI 生成，日用品图标为项目绘制的 SVG，见 [images](docs/images)。
