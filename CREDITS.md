# 深霧倖存：素材與授權

- 角色、殭屍、武器、場景：本專案自製
- 音效：下方 Freesound 錄音，其餘由本專案以程式合成
- three.js 0.170.0（MIT）
- PeerJS 1.5.4（MIT）
- Noto Serif TC（SIL Open Font License 1.1）

- 警察角色：設計圖由使用者以 GPT 產生，模型與骨架在 Blender 製作（art/police.py、art/rig.py）
- 安全屋：設計圖由使用者以 GPT 產生，模型、材質與燈光在 Blender 製作（art/house.py、art/tex.py、art/hbake.py）；門、地圖與電台貼圖取自設計圖
- 屋外街道、廢屋、車輛、植物：依安全屋設計圖的畫風，在 Blender 自製（art/town.py、art/tex2.py、art/tbake.py）

## 字體

- WDXL Lubrifont TC、Noto Sans TC、Iansui（芫荽）：SIL Open Font License 1.1，由 Google Fonts 提供。

## V2 新增

- 女主角、聽行者、吐酸者、巨力者、斧頭、球棒：設計圖由使用者以 GPT 產生，在 Blender 建模、上骨架（art/sheet.py、art/melee.py）
- 四款車輛、道具、海邊樓房、加油站、超市、檢查哨：設計圖由使用者以 GPT 產生，在 Blender 建模；部分貼圖取自設計圖（art/atlas.py、art/modern.py）
- 溺水船長、燈塔守望者、深淵之母、八把結合武器與船錨：設計圖由使用者以 GPT 產生，在 Blender 建模、上骨架（art/bcrop.py、art/sheet3d.py、art/mix.py）

- 戰鬥介面與選單的紙張、素描圖示：由使用者以 GPT 產生，在 Blender 裁切合成（art/paper.py、art/sheet.py）

## 錄音音效（Freesound，CC0 公眾領域）

- shot1.mp3：9mm pistol shot（https://freesound.org/s/427592/）
- shot2.mp3：Desert Eagle Gunshot（https://freesound.org/s/330634/）
- shot3.mp3：Gunshot001（https://freesound.org/s/136766/）
- magin1.mp3：1911 Reload（https://freesound.org/s/396331/）
- slide1.mp3：Pistol slide release（https://freesound.org/s/233320/）
- slide2.mp3：GunSLide（https://freesound.org/s/155174/）
- growl1.mp3：zombie growl（https://freesound.org/s/323819/）
- growl2.mp3：Zombie Moan（https://freesound.org/s/426628/）
- growl3.mp3：Zombie Groan 0（https://freesound.org/s/754438/）
- alert1.mp3：Zombie Demon Scream（https://freesound.org/s/435651/）
- alert2.mp3：Mutant Scream（https://freesound.org/s/396797/）
- attack1.mp3：Zombie Bite（https://freesound.org/s/518155/）
- death1.mp3：Zombie Death 1（https://freesound.org/s/555412/）
- death2.mp3：zombie death（https://freesound.org/s/744096/）
- melee1.mp3：Punch_02（https://freesound.org/s/118513/）
- melee2.mp3：Hit by metal baseball bat（https://freesound.org/s/684607/）
- chop1.mp3：Chopping wood 01（https://freesound.org/s/421928/）
- chop2.mp3：Chopping wood 02（https://freesound.org/s/421929/）
- chop3.mp3：Chop（https://freesound.org/s/536736/）
- hurt1.mp3：Voice_AdultMale_PainGrunts_09（https://freesound.org/s/547209/）
- hurt2.mp3：PlayerHurt2（https://freesound.org/s/515624/）
- stepg1.mp3：Rustling Grass 4（https://freesound.org/s/396016/）
- stepg2.mp3：Rustling Grass 2（https://freesound.org/s/396013/）
- stepc1.mp3：concrete footstep 3（https://freesound.org/s/166507/）
- smash1.mp3：Crate Break 4（https://freesound.org/s/66780/）
- smash2.mp3：Wood Break（https://freesound.org/s/443293/）
- door1.mp3：Creaky Door Closing Slowly（https://freesound.org/s/590950/）
- treefall1.mp3：A Tree Falling Down（https://freesound.org/s/139952/）
- clang1.mp3：Clank Car Crash Collision（https://freesound.org/s/151624/）

## 美術

- 介面圖示、面板素材、職業插圖：由 ChatGPT 圖像生成，程式裁切（art/ui.py）
- 角色、殭屍、武器、建築：Blender 製作

## 背景音樂
- 《Fog Shelter - Menu and Day》《Fog Shelter - Night and Boss》：以 Suno（免費方案，僅限非營利使用）生成，剪輯成主選單、白天、夜晚、王戰四段循環

## 新增音效（Freesound，CC0）
- 無人機啟動與飛行：683300 Dji Mavic Mini 2 take-off
- 介面紙張聲：353125 Paper Rustle、369960 Umblättern (kurz)
- 霰彈槍：773873 shotgun shoot
- 衝鋒槍：165390 Classic Gunshot
- 步槍：163460 Sniper Shot
- 十字弓：752211 Crossbow Fire XI
- 魚叉砲：468854 29_Disparo_Arpon
- 電鋸：118972 Chainsaw
- 火焰噴射器：490166 Flamethrower
- 冷凍槍：371839 J7_fire extinguisher
- 電磁砲：483883 Charge up、881279 Lightning Gun Shot
- 釘槍：131304 air_nailer_single_shot_1
- 深淵之書：151709 Cthulhu Roar、351373 TentacleSnap

## 新增武器
- 9 種特殊造型由 ChatGPT 出設計圖，Blender 建模；霰彈槍、衝鋒槍、步槍直接在 Blender 建模（art/arms.py）
