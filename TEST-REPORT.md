# NeedWise v0.4.31 verification

Date: 10 December 2026

## Current release scope

v0.4.31 merges planning and shopping into one Shop workspace, retains three tabs with state-derived completion, moves product comparison and replacement into each list item's modal, and removes weight sliders, technical scores and duplicate navigation/actions. Existing stock, budget, purchase snapshots and old planning URLs remain compatible.

The current complete Node/jsdom regression run passed 312/312 tests. The formal unit-test change report records 38 focused and inherited cases, all passing, including 12 new or updated cases. Tests cover tab state, old URL compatibility, mobile pagination state, replacement preview/save/confirmation, frozen purchase details, budget checks, cancellation, storage failures and cross-tab conflicts. No line coverage was collected. Real browser rendering, phone hardware, camera and OCR service behaviour were not visually verified in this release.

## Previous release: v0.4.30

v0.4.30 targets the single selected finding: a Not bought item restored after a saved ordinary plan edit can display one selection but record the original or reject a stale snapshot. The repair preserves a deferred choice during ordinary edits, aligns missing or stale choices at restoration, retains valid frozen prices and uses the same purchase details for the current-selection display. The original plan remains unchanged.

The selected finding passed targeted semantic recheck. No tests, compilation, lint or browser checks were run; reload migration, runtime storage failure, cross-tab concurrency, physical devices and unusual historical states were not exercised. Earlier verification results below belong to their original releases, not v0.4.30.

## Previous release: v0.4.29

v0.4.29 addresses exactly three selected findings: short-viewport catalogue cards overlapping the pager, ordinary plan edits blocked after Not bought, and scanner/receipt tool names overriding their visible labels. The catalogue panel and grid retain their min-content height and the product workspace allows local scrolling. Plan edits create a purchase snapshot only for an available shopping row. Tool buttons use their visible text as their accessible name.

All three selected findings passed targeted semantic recheck. No tests, build, compilation, lint, browser interaction, physical-device or voice-control checks were run. Runtime storage failure, cross-tab concurrency and unusual historical states were not exercised. Earlier test totals and browser previews below remain historical results, not v0.4.29 verification.

## Previous release: v0.4.28

v0.4.28 fixes saved product/quantity selections during shopping. The real task-form save path stores a validated choice snapshot; Current selection, the purchase confirmation and the stock/budget entry share it, while the original plan remains unchanged. Targeted semantic recheck passed. No purchase tests, compilation, lint or regression suite were run in this repair workflow.

Product & receipt now shows compact scanner/receipt tools above an always-visible, paginated catalogue without top-level tabs. Browser previews at 2000x1047, 1366x900, 768x1024, 390x844 and 360x640 showed no main-content scrolling or off-screen buttons. Mobile pagination and both native tool dialogs were exercised. The catalogue regression assertions were updated for the requested no-tab layout but were not run.

Existing edits saved before choice snapshots were introduced need to be saved again in Change product / quantity. Direct low-level task mutations, physical phones, native apps, cameras, keyboards and enlarged text were not verified. These browser previews are not a formal GUI test pipeline. Earlier test totals below belong to their original releases, not v0.4.28.

## Previous release: v0.4.27

v0.4.27 仅调整页面空间利用与英文界面。Tab 使用紧凑按钮组，主要面板利用剩余高度，库存和通用列表按真实可用空间分页；英文覆盖主 Tab、菜单、分页、空状态、辅助标签、扫码及商品查询错误。用户输入内容和中文识别规则保留，不改变库存、预算、购买来源或存储逻辑。此前未通过语义复检的采购补丁单独保留，不包含在本次发布中。

新增大屏容量与焦点保留、七个主要页面英文正文及可访问标签的回归检查。已有通知高度测试的测量桩补充真实 tbody 起点，原可见条数、保存数据、预算及购买断言不变。正式结果以本轮串行回归和实际页面预览为准，不沿用以下历史版本结论。

串行构建及源码语法检查通过，完整 Node 回归 **311/311 通过，0 失败，0 跳过**。新增 10 项回归覆盖大屏容量、七页英文、规划 Tab 即时分页与弹窗关闭后的页码和焦点恢复。两个新增场景的测试设置已按原生行为修正：明确先切到日期 Tab，并模拟测试桩未派发的原生 close 事件；没有放宽原有业务断言。

真实浏览器预览完成 **35 个场景，0 失败**，覆盖 2000×1047、1366×900 和 390×844 的七个主要页面，以及规划核对／清单 Tab、手机辅助 Tab、手动路径和日历周／日视图。无主内容滚动、越界控件或中文界面文本；大屏库存显示 7 项，手机显示 3 项，首页仅余常规内边距，库存与购物面板底部空档为 0。所有发布模块统一使用 0.4.27 缓存版本。

以上为 Node 回归与隔离浏览器预览，不是正式 GUI 流水线、实体手机或原生 App 验收；未测试实体摄像头、手机键盘与高倍文字缩放，极小屏幕及长弹窗仍保留必要局部滚动。

## Previous release scope

v0.4.26 改为紧凑页内 Tab、列表分页和手机菜单。首页、库存、购物与工具分别保留一个可见面板；偏好保持三个主 Tab，相关设置组在手机上分页。核对、计划项、商品建议、目录及完整库存历史均可按页访问；比较、偏好选项和辅助说明使用原生弹窗。隐藏面板保留原 DOM、字段和草稿，错误字段会展开对应 Tab 和分页后获得焦点。

完整 Node 回归 **301/301 通过、0 失败、0 跳过**。新增 14 项交互回归涵盖单面板、键盘导航、页码保留、全部历史可达、无效字段展开、手机菜单焦点、选项和工具弹窗、切换商品偏好后分页刷新以及保存后位置保留。旧测试只调整新 Tab／弹窗的入口和主 Tab 查询范围，原预算、库存、购买及数据冲突断言保留。

真实浏览器预览检查了 1366×900 与 390×844 的七个主要页面，以及手机手动设置、商品偏好、情境、其他建议和商品目录。已修正辅助概览堆叠、月历多余间距、手机偏好未刷新分页和建议面板过长；这些常用场景无页面滚动、横向溢出或越界按钮。预览使用隔离的示例数据，不是物理手机或原生 App 验收；极小屏幕、键盘和放大文字时保留必要局部滚动。

串行构建与源码语法检查通过；新增工作区样式和全部发布模块统一使用 0.4.26 缓存版本，没有改存储 schema、依赖或采购规则。

## Previous repair scope

v0.4.25 仅处理两个选中评审问题。冻结清单的 Record purchased 不再依赖实时推荐是否存在或带预算 issue；购买入口显式传递来源，只有购物清单使用冻结快照，普通建议默认按当前任务和目录确认及记账。实际预算和防重复检查保留，已标为 Not bought 的清单项须先恢复，失效的清单来源不会回落到实时目录。

补充目录涨价、实时任务消失、同 ID 不同当前商品和包数，以及清单来源失效、未买状态、预算不足与重复购买的精确回归断言。既有快照测试只增加正确的来源输入，原金额、库存、状态、预算和防重复断言不变。这些用例未运行；本轮不执行测试、构建、编译、lint 或其他代码命令校验，也不声称完成真实浏览器确认窗口或移动设备验收。发布副本通过同步复制和缓存版本更新生成，不属于测试结果。

## Previous repair scope

v0.4.24 仅处理选中评审问题。购买确认与真实记账共用 taskPurchase 明细；shopping 阶段使用已确认清单的名称、包数、包装、单位和总价，不再使用后来被覆盖的目录值。普通手动购买保留当前目录行为，重复购买与实际余额检查继续保留。新增四个回归场景，涵盖商品覆盖、新目录价格超预算、普通购买、实际余额不足及重复购买，但未运行这些用例。

购买缺陷通过源码与修复 diff 的语义复检。发布日历缺失属于前序版本已消除的问题：日期弹窗、三个 Tab 和逾期入口已在发布目录中，不重复修改页面。本次以同一源码和 0.4.24 缓存版本同步发布副本，未运行测试、构建、编译、lint 或其他代码命令校验；以下历史版本的测试通过数量不代表本次修复已运行回归。本轮未执行原生浏览器确认窗口或视觉验收。

## Previous release scope

v0.4.23 移除日历下方的 Upcoming & overdue 面板，将所有未完成的 planned/postponed 任务高亮在实际日期，包含所选用品以外的任务。暖黄色边框、圆点和数量标签标识待购，红色标识逾期；普通日期底色保持不变。高亮日期直接打开 Purchases，普通日期仍可查看 Stock，切换 Tab 会更新弹窗标题。异常任务保留提醒并标明 Needs review，不作为可用的预计补货。导出移到工具栏，跨月逾期通过紧凑工具栏入口进入对应日期。

串行构建通过；完整 Node 回归 **275/275 通过、0 失败、0 跳过**。新增六项 DOM 回归核对移除重复列表、待购/逾期/未来日期状态、多用品数量和可访问名称、点击直达采购与无副作用、试算开关不隐藏提醒、已完成和取消不高亮、异常任务禁止确认，以及跨月逾期定位与焦点恢复。针对性执行 **22/22 通过**。样式解析成功，37 个发布模块与版本转换后的源码一致，入口使用 0.4.23。

以上为 Node/JSDOM/fake-indexeddb、样式语法和发布资产验证；本轮未执行真实浏览器视觉或手机验收，不声称已经验证全部屏幕的高亮可读性与布局。

## Previous release scope

v0.4.22 将页底的日期库存和任务面板移入原生模态弹窗，使用 Stock、Scenarios、Purchases 三个标签页。沿用共享弹窗头部、关闭按钮与配色；打开和切换只改变界面状态，关闭后聚焦原日期。相邻月份格子不切换当前月份，情境保存后保留日期和标签页，旧弹窗排队的关闭事件不能关闭重绘后的详情。只读详情不触发丢弃表单确认，实际编辑和购买仍走原核对、保存和预算规则。

串行构建通过；完整 Node 回归 **269/269 通过、0 失败、0 跳过**。新增七项 DOM 回归核对默认隐藏、日期打开、单面板标签切换、方向键/Home/End、关闭和 Esc 焦点恢复、情境保存与非法输入、相邻月份，以及离页后不重开旧弹窗。针对性执行 **18/18 通过**。样式解析成功，37 个发布模块与版本转换后的源码一致，静态入口使用 0.4.22。

以上为 Node/JSDOM/fake-indexeddb、样式语法和发布资产检查，不是原生浏览器视觉或移动设备验收；尚未测量真实弹窗尺寸、原生焦点锁定和手机溢出。响应式弹窗保留内部滚动，不能据此声称所有屏幕完全不需要滚动。

## Previous release scope

v0.4.21 新增小标签日历情境、日历内新增和编辑、主动公开商品草稿、扫码与当前清单比较、真实目录优先，以及自定义权重排序。保留三个偏好 Tab、原三种优化目标、硬排除、预算、库存和购物确认流程。公开资料没有价格，也不自动证明成分完整性；只有核对并保存才进入本地商品目录。

串行构建通过；完整 Node 回归 **262/262 通过、0 失败、0 跳过**。新增及修改的单测报告登记 **28 项通过**，针对性执行含受影响旧用例 **46/46 通过**。覆盖情境端点与重叠、旧类型兼容、标签开关、焦点、GTIN、固定无凭据 API、资料缺失和错误、取消迟到响应、权重生效、包装开关、真实目录优先、冻结购物价格、扫码替换预览及购买无副作用。旧用例增加标签核对声明和最终显式模式选择，未删除原预算或状态断言。

CSS 全部解析成功；36 个发布 JavaScript 模块按构建版本转换后与源码逐一一致，静态入口指向 0.4.21。未采集代码覆盖率，不声称覆盖率达标。以上为 Node/JSDOM/fake-indexeddb 与样式语法验证；未执行真实浏览器视觉、实体摄像头或手机扫码验收。公开 API 只读探测验证了实际 JSON 与 CORS，运行期网络不可用时保留手工补录。

## Previous release scope

v0.4.20 merges five preference tabs into three: Household & shopping, Product choices, and Routine changes. The first tab combines household/budget and shopping rhythm; the second combines brand/ingredient filters and recommendation weights. Both show related groups together instead of requiring another tab click. Routine forms remain independent. All 18 preference field names, default values, enabled fields and validation rules are retained; the existing tab controller reveals invalid controls in their new parent panel. Five illustrations now serve as small group-header accents rather than large side columns. Desktop groups sit side by side, narrow layouts stack, and the previous viewport-filling flex rules are removed.

The production build and complete Node suite passed **237 tests with 0 failures and 0 skipped**; the 51-case targeted interaction run also passed. Adapted tab tests assert exactly three panels, all preference fields in their intended merged panel, five decorative group illustrations, nonmutating navigation, unchanged FormData, draft retention, hidden invalid-field focus, one-time household scaling, separate scenario saves, keyboard navigation and save-failure focus. The stylesheet parsed successfully, and all 30 published JavaScript modules matched their source with the 0.4.20 import version.

These are Node/JSDOM/fake-indexeddb and CSS syntax checks. Native-browser or physical-device visual validation has not been performed for this release.

## Previous release scope

v0.4.19 balances the desktop preference workspace instead of adding more content. For viewports at least 1001 pixels wide and 700 pixels tall, the main area has a minimum viewport height and uses a vertical flex layout. The preference card grows into the remaining space, the active tab centers the form alongside a larger illustration, and the save region remains in normal flow at the bottom. Intrinsic content minimums are retained; no fixed height, maximum height, absolute footer or overflow clipping is introduced. Compact layouts remain unchanged below the desktop width or height thresholds. No JavaScript, form, validation or saving behavior changed.

The production build and complete Node suite passed **237 tests with 0 failures and 0 skipped**. The full stylesheet parsed successfully, and all 30 generated JavaScript modules matched their source with the 0.4.19 import version. Existing tab, illustration, focus, independent-save and draft regressions remain passing.

These checks do not measure native-browser layout. The viewport fill and responsive overflow behavior have not been visually retested in a real browser or on a physical device this round.

## Previous release scope

v0.4.18 adds five local SVG illustrations to the preference tabs: a home and savings jar, a shopping calendar and tote, household products, a balancing scale, and a travel suitcase. All use the existing soft green, blue and cream palette, rounded strokes, gentle gradients and ground shadows. Each tab places its illustration alongside the unchanged form on desktop and uses a compact 126-by-108 illustration above the form on narrow screens. Images have intrinsic dimensions, an empty alt attribute, and an aria-hidden noninteractive wrapper. No preference, validation, tab selection or saving logic changed.

The production build and complete Node suite passed **237 tests with 0 failures and 0 skipped**. The added illustration case checks one unique local image per tab, decorative accessibility, stable dimensions, valid SVG viewBoxes, no active SVG content, and unchanged FormData after switching tabs. All previous tab, focus and save regressions remain passing. The five SVG files total about 10 KB.

These are Node/JSDOM/fake-indexeddb and SVG syntax checks, not native-browser screenshot or physical-device visual validation. Responsive CSS has been implemented without clipping; rendered artwork and small-screen layout have not been visually retested this round.

## Previous release scope

v0.4.17 replaces the stacked preference page with five selectable tabs: household and budget, shopping rhythm, product preferences, recommendation weights, and routine changes. Hidden panels keep their enabled fields in one settings form; validation reveals and focuses the first invalid field. Routine forms remain separate. Saving retains tab selection and keyboard focus, preserves unsubmitted entries in the other forms, and never applies a routine draft as a preference save. Repeated explanations and default routine history are collapsed or removed; compact responsive grids keep normal scrolling available on small screens.

The production build and complete Node suite passed **236 tests with 0 failures and 0 skipped**. Seven new preference-tab cases cover single-panel selection, non-nested forms, nonmutating navigation, multi-tab saves, one-time household scaling, hidden invalid fields, independent routine saves, retained drafts, keyboard tab order, and focus after failed saves. Existing assistant and sentence-shortcut cases now assert or use the visible routine tab.

These are Node/JSDOM/fake-indexeddb checks, not a native-browser visual pass. Responsive CSS is implemented without fixed-height clipping; physical-device layout has not been retested for this release.

## Previous release scope

v0.4.16 adds compact stock pagination: four items on a normal desktop view, fewer on a narrow or short viewport, retained page selection after saves, automatic visibility for new essentials, and page clamping after deletion. Paging only toggles existing DOM rows; it does not write household records or rebuild dialogs. The table removes repeated usage-observation counts, daily-rate lines and the explanatory footer while retaining amounts, estimate labels and outlook warnings. Narrow panels use compact cards, and empty history stays hidden.

The production build and complete Node suite passed **229 tests with 0 failures and 0 skipped**. Eight new inventory-pagination cases cover page boundaries, nonmutating navigation, edit/save page retention, addition, deletion, narrow views, measured height below notifications, empty inventory and retained uncertainty labels. The older inventory persistence assertion now checks the saved observation directly instead of the removed visible observation-count text. Four previously unexecuted focus cases failed on the prior release baseline because JSDOM ignores blur after a button becomes disabled. The test simulator now blurs before disabling; all original assertions remain, and all nine focus cases passed. No production focus logic was changed for this issue.

These are Node/JSDOM/fake-indexeddb checks, not a real-browser or physical-device visual pass. Responsive layout is implemented in CSS but was not verified on a physical device this round.

## Previous repair scope

v0.4.15 only addresses the two selected review findings. The static-entry finding was already resolved by the v0.4.14 release commit, which included the updated docs entry and modules. The new fix records the planning stock-dialog opener and restores it after a successful save and redraw; failed saves retain focus inside the modal, and close/cancel/redraw discard stale records. The new fix passed source-and-diff semantic recheck. Five modal-focus regression cases were added but not executed. No tests, compilation or lint commands were run for this repair. Published modules are generated by a single synchronous copy-and-version step, not by a test command.

## Previous repair scope

v0.4.14 applies targeted review-report fixes: capture planning focus before controls are disabled and restore it after saving, show the confirmed shopping date read-only while shopping, reject stale date-form submissions, and preview the candidate list using the same calculation as confirmation. The three clickable tabs were already present in the v0.4.13 published assets and remain intact. The three new fixes passed source-and-diff semantic recheck; the tab finding was confirmed already resolved. Nine regression cases were added but not executed. This review-driven repair did not run tests, compilation or lint commands. Release assets are copied from source with the release import version; this packaging step is not a test result.

## Previous release evidence

The results below belong to v0.4.13 or older releases, not to the new v0.4.14 fixes.

This release turns the planning tracker into three clickable, in-page tabs. Only the selected panel is visible, with the existing green highlight indicating selection and separate ticks indicating completed steps. Tabs support clicks, arrow keys, Home and End; switching does not save household data or destroy unsaved date, budget or note inputs. The date form is available in the first tab, all stock checks are grouped in the second, and the saved list, active purchases or completed result appear in the third. Opening the review tab cannot bypass unfinished checks. The complete Node suite passed **207 tests with 0 failures and 0 skipped**.

The 13 mission UI cases include five new tab regressions and expanded saved-stage/conflict assertions. They cover ARIA tab/panel relationships, a single visible panel, keyboard focus, draft preservation across clicks and saves, selection independent of completion, invalidated stock checks and updated-list confirmation. The GUI testing entry was loaded, but the current runtime does not expose the execution agent required by that workflow. No real-browser visual or mobile-layout pass is claimed for v0.4.13; the checks below remain historical evidence only.

The earlier v0.4.7 release removed the two redundant Household stock and Shopping list buttons from the bottom of Plan this shop, together with their unused divider styling. Sidebar and shared-header navigation remain.

The retained v0.4.6 interface has one main stock table with one Update button per essential. The duplicate stock-card grid and three external action shortcuts are removed. Update opens a card-style editor whose action dropdown selects purchase, low-stock estimate or recount; advanced settings, use/disposal and deletion sit inside More options. Scan a product and Record a receipt open native dialogs over the current page. The Product & receipt hub has two clear launch cards and a catalogue. The essential editor and both capture dialogs have a top-right close control. Business pages use one shared title and compact step navigation instead of repeated headings and dividing lines. The homepage's large illustrated welcome area, palette, planning rules, barcode decoder and receipt OCR remain.

## Automated checks

The final production build and complete Node suite passed **207 tests with 0 failures and 0 skipped**. The seven cases introduced in v0.4.6 continue to cover capture dialogs, resource cleanup, draft preservation and shared page headings. The retained stock-update case also checks one table, one row action, the card summary, internal mode switching and correct purchase/recount writes. Existing capture/navigation cases remain in the suite.

| Area | Checked behaviour |
| --- | --- |
| Planning tabs | Click and keyboard selection, one visible panel, separate completion status, retained form drafts, blocked premature preparation/shopping and saved-date reconfirmation |
| Capture dialogs | Opening scanner/receipt keeps the current route and writes nothing; closing/reopening keeps edited receipt rows; lookup, photo and manual fallbacks remain |
| Resource lifecycle | Close and Escape stop fake camera tracks and OCR workers; late recognition results cannot change retained text or product details |
| Save and drafts | Reviewed receipts save atomically; unsent assistant questions remain; changed background preference fields, checkboxes, draft budget and range/output values survive refresh without being applied as saved preferences |
| Conflict and closing | Another tab's save preserves the open receipt draft and blocks stale purchase writes; essential editor's X remains usable during a conflict; closing does not change committed data |
| Inventory overview | One visible stock table, no duplicate grid, one Update per row, correct selected card, three internal action modes and non-stacked advanced editors |
| Header | Six business pages have one shared h1; manual navigation belongs to that header; the essential editor closes from its top-right control without saving |
| Retained functionality | Catalogue dropdown matching, forecasts, budgets, shopping mission stages, review before saving, actual purchases, calendar navigation/export, atomic database revisions, barcode pixels and real bundled receipt OCR |

The suite uses Node, JSDOM and fake-indexeddb. Camera/OCR cancellation cases use controlled fakes; actual decoder and bundled OCR fixture tests also remain. Passing these cases does not certify physical camera compatibility, photographed-receipt accuracy or prediction accuracy.

## Native-browser checks completed for v0.4.7

On the separate local example household, the bottom `.mission-setup-links` container and its two button labels were absent. The inventory/shopping sidebar entries and Step 3 / Next: Review & shop header navigation remained. The active trip's existing ready-state controls were retained. The actual module URL used `?v=0.4.7`, and no browser JavaScript errors were recorded. No household save, purchase or reset was performed.

The earlier detailed interface checks below were performed for v0.4.6 and are retained as historical evidence; they were not repeated or relabelled for this small release.

## Native-browser checks completed for v0.4.6

Checks used a separate local example household. No public household records were modified.

- At **1280 × 720 px**, inventory showed one main table with six rows and exactly one Update per row, with no duplicate stock grid. The compact shared header contained title, back link, step and next action in one header area. Duplicate opening headings and the extra divider were absent.
- Row Update opened the correct illustrated stock card (Toothpaste: 35 ml and about 11 days). Its internal purchase mode showed pack count/price and hid remaining-stock fields; low/recount switched within the same popup. More options → Edit essential settings closed the stock popup before opening precise editing. Closing used no Save.
- Inventory Scan a product opened the scanner dialog without changing `#inventory`. Manual lookup of `DEMO-01` displayed the matching product inside it. Closing returned to the same stock page.
- Record a receipt opened its own dialog on the same route. Pasted receipt text produced review rows; Escape and reopening retained the text and draft rows. No purchase confirmation was used in this browser check.
- The essential editor's top-right X closed an unfinished item without changing the route or recording it.
- At **390 × 844 px**, the scanner dialog measured **343 × 812 px**, within the viewport. Its top-right close control was visible and measured **40 × 40 px**. Document width was **375 px**, with no page-wide horizontal overflow.
- The phone stock table was **740 px** wide inside a **337 px** horizontal scrolling wrapper; the page itself did not overflow. Its stock-update dialog measured **343 × 812 px**, with a visible **40 × 40 px** close control and no internal horizontal overflow.
- The phone tool hub displayed the two separate launch cards and one shared heading. The temporary viewport override was reset after checking.
- No browser JavaScript errors were recorded during these checked flows.

These checks describe the stated paths, not every browser, device or input. Physical-camera permissions and photographed-receipt OCR were not repeated for this interface release. Earlier evidence remains in Git history and is not relabelled as fresh verification.

## Boundaries

- Opening and closing capture stays on the current page. From another page, Record this purchase can still enter the inventory purchase editor; the existing unsaved-form confirmation protects background edits.
- Capture draft retention lasts while that page's DOM remains. Confirming navigation away can discard unsaved capture drafts. Recognition alone never records a purchase.
- Conversation replies remain local rules/static demonstrations. There is no language-model backend, live retailer price lookup, cloud household sharing or automatic ordering/payment.
- Receipt OCR uses a real bundled local model. Recognition rows, units, dates and GBP amounts require review. Product prices remain synthetic examples or dated user-reviewed snapshots.
- Existing storage, budget and mission limits remain. Clearing browser site data can remove records; cross-device sync and historical trip-list UI are not implemented.
- No measured saving, real user study, physical-camera certification or full accessibility audit is claimed.
- Publication is verified against the checked source tree and the actual served versioned assets after merge. A local build or upload alone does not prove GitHub Pages is current.
