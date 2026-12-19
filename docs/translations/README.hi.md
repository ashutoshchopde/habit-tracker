# हैबिट ट्रैकर

**बेहतर आदतें बनाएँ। अपनी प्रगति दर्ज करें। अपने डेटा पर नियंत्रण रखें।**

यह गोपनीयता और ऑफ़लाइन उपयोग को प्राथमिकता देने वाला हल्का Progressive Web App (PWA) है। अपनी दिनचर्या बनाएँ, streaks (लगातार दिनों तक आदत पूरी करने का क्रम) को ट्रैक करें और अपनी प्रगति देखें — बिना अकाउंट, सब्सक्रिप्शन या क्लाउड सिंक के।

> **समुदाय द्वारा अनुरक्षित हिंदी अनुवाद — समीक्षा लंबित।** यह अनुवाद समुदाय के योगदान के रूप में दिया गया है। भाषा और तकनीकी शब्दावली की किसी हिंदी-भाषी समीक्षक से पुष्टि अपेक्षित है। अंग्रेज़ी [README.md](../../README.md) ही परियोजना का मूल और आधिकारिक दस्तावेज़ है; किसी अंतर की स्थिति में उसी को मानें।

[**लाइव ऐप खोलें**](https://ashutoshchopde.github.io/habit-tracker/) · [रिलीज़](https://github.com/ashutoshchopde/habit-tracker/releases) · [बग रिपोर्ट करें](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=bug_report.yml) · [नई सुविधा का सुझाव दें](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=feature_request.yml)

[![CI](https://github.com/ashutoshchopde/habit-tracker/actions/workflows/ci.yaml/badge.svg)](https://github.com/ashutoshchopde/habit-tracker/actions/workflows/ci.yaml)

![iPhone PWA preview में Today, Stats और Settings का छोटा प्रोडक्ट टूर](../demo/habit-tracker-tour.gif)

---

## Habit Tracker क्यों?

आपकी आदतें व्यक्तिगत हैं। उनसे जुड़ा डेटा भी आपके पास ही रहना चाहिए।

Habit Tracker को इस तरह बनाया गया है कि रोज़ाना नियमितता बनाए रखना आसान हो और आपका डेटा आपके डिवाइस पर ही रहे। इसे फ़ोन या डेस्कटॉप पर इंस्टॉल करें, अपनी दिनचर्या बनाएँ और प्रगति देखें। ऐप लोड होकर कैश हो जाने के बाद, इंटरनेट कनेक्शन न होने पर भी इसका उपयोग किया जा सकता है।

- **डिज़ाइन से ही निजी:** आदतों का डेटा आपके ब्राउज़र के IndexedDB में रखा जाता है। IndexedDB उपलब्ध न होने पर ही `localStorage` compatibility fallback इस्तेमाल होता है।
- **ऑफ़लाइन उपयोग:** Service Worker ऐप की मुख्य फ़ाइलों (app shell) और assets को कैश करता है।
- **अकाउंट की ज़रूरत नहीं:** रजिस्ट्रेशन, सब्सक्रिप्शन या क्लाउड अकाउंट की आवश्यकता नहीं है।
- **हल्का और सरल:** HTML, CSS और vanilla JavaScript से बना है; कोई runtime package dependencies नहीं हैं।

## सुविधाएँ

### अपनी दिनचर्या बनाएँ
- रोज़ाना, सप्ताह के चुने हुए दिन, सप्ताहांत, साप्ताहिक, पखवाड़े में, कस्टम फ़्रीक्वेंसी और किसी खास दिन के शेड्यूल।
- Morning, Afternoon, Evening और Anytime habit groups।
- Fitness, Reading, Focus और Sobriety के लिए शुरुआती habit packs।
- अपनी पसंद के habit icons, colours और themes।

### नियमितता बनाए रखें
- एक टैप में किसी आदत को पूरा चिह्नित करें।
- मौजूदा और अब तक की सबसे लंबी streak ट्रैक करें।
- वैकल्पिक weekly streak grace।
- Streak milestones और पूरा करने पर मिलने वाले उत्साहवर्धक संदेश।
- हर दिन के नोट्स के साथ मासिक कैलेंडर।

### अपनी प्रगति समझें
- रोज़ाना की पूर्णता दिखाने वाला progress ring।
- मासिक गतिविधि का heatmap।
- सबसे अच्छा दिन और सबसे नियमित आदत जैसी जानकारी।
- साझा करने योग्य 1080 × 1080 streak cards।

### अपने हिसाब से बनाएँ
- Light, Dark और System appearance।
- Nord, Dracula, Catppuccin, Solarized, Gruvbox और GitHub themes।
- अपनी custom theme JSON इम्पोर्ट करें।
- Add Habit shortcut के साथ इंस्टॉल किया जा सकने वाला PWA।

### अपने डेटा पर नियंत्रण रखें
- JSON export और import।
- वैकल्पिक AES-GCM एन्क्रिप्टेड JSON exports।
- Spreadsheet के लिए CSV export।
- `.ics` फ़ॉर्मैट में calendar export।
- समय-समय पर बनने वाले स्थानीय auto-backups।

## अभी इस्तेमाल करें

**लाइव ऐप:** https://ashutoshchopde.github.io/habit-tracker/

ऐप आज़माने के लिए इंस्टॉलेशन ज़रूरी नहीं है।

### iPhone पर इंस्टॉल करें
1. Safari में लाइव ऐप खोलें।
2. **Share → Add to Home Screen** पर टैप करें।
3. Home Screen से Habit Tracker खोलें।

### Android पर इंस्टॉल करें
1. Chrome में लाइव ऐप खोलें।
2. ब्राउज़र मेन्यू खोलें।
3. **Install app** या **Add to Home Screen** चुनें।

Service Worker ऐप की मुख्य फ़ाइलों और assets को कैश करता है। Navigation requests में पहले नेटवर्क का उपयोग होता है; नेटवर्क उपलब्ध न होने पर कैश किए गए app shell का सहारा लिया जाता है। Static assets उपलब्ध होने पर कैश से दिए जाते हैं और उसी origin से रीफ़्रेश करने की कोशिश की जाती है।

## लाइव डेमो और छोटा परिचय

**[Habit Tracker खोलें](https://ashutoshchopde.github.io/habit-tracker/)** — इसे आज़माने के लिए अकाउंट या इंस्टॉलेशन की आवश्यकता नहीं है।

ऐप का छोटा परिचय देखने के लिए इसे नए browser profile में खोलें और ये चरण अपनाएँ:

1. कुछ उदाहरण वाली आदतें और हाल का इतिहास जोड़ने के लिए **Settings → Load sample data** खोलें।
2. **Today** पर लौटें, किसी आदत को पूरा चिह्नित करें और रोज़ाना की प्रगति में बदलाव देखें।
3. Activity heatmap और हर आदत की प्रगति देखने के लिए **Stats** खोलें।
4. **Settings → Appearance** में Light और Dark के बीच बदलाव करें।
5. **Settings → Theme** में पहले से उपलब्ध palette देखें या अपनी custom theme इम्पोर्ट करें।

Sample data उसी ब्राउज़र के IndexedDB में सेव होता है। IndexedDB उपलब्ध न होने पर ही `localStorage` fallback इस्तेमाल होता है। साफ़ डेमो के लिए अलग browser profile इस्तेमाल करें। Site storage साफ़ करने से पहले अपना व्यक्तिगत डेटा export कर लें।

## गोपनीयता और ऑफ़लाइन व्यवस्था

Habit Tracker के लिए अकाउंट या किसी remote data service की आवश्यकता नहीं है। आदतों के रिकॉर्ड ब्राउज़र के IndexedDB में रखे जाते हैं; IndexedDB उपलब्ध न होने पर `localStorage` fallback इस्तेमाल होता है।

Service Worker:
- केवल same-origin GET requests को संभालता है।
- Navigation के लिए network-first तरीका अपनाता है। नेटवर्क उपलब्ध न होने पर कैश किए गए app shell का उपयोग करता है।
- उपलब्ध होने पर assets कैश से देता है और उन्हें उसी origin से रीफ़्रेश करने की कोशिश करता है।

Content Security Policy कनेक्शन को ऐप के अपने origin तक सीमित करती है। ऐप में analytics या third-party tracking शामिल नहीं है।

**अपने डेटा का बैकअप रखें:** ब्राउज़र स्टोरेज स्थायी नहीं होता। ब्राउज़र या साइट का डेटा साफ़ करने से आपकी आदतें मिट सकती हैं। नियमित रूप से डेटा export करें और एन्क्रिप्टेड export के पासवर्ड सुरक्षित रखें।

## तकनीक

- HTML5
- CSS3
- Vanilla JavaScript
- Browser IndexedDB (localStorage compatibility fallback only if IndexedDB is unavailable)
- Service Workers
- Web App Manifest
- Web Crypto API

किसी framework, build step या runtime package installation की आवश्यकता नहीं है।

## स्थानीय रूप से चलाएँ

Repository clone करें:

```bash
git clone https://github.com/ashutoshchopde/habit-tracker.git
cd habit-tracker
```

स्थानीय सर्वर शुरू करें:

```bash
python3 -m http.server 4173
```

अपने ब्राउज़र में http://localhost:4173 खोलें।

Service Worker और PWA सुविधाओं के लिए स्थानीय HTTP server आवश्यक है। `file://` के माध्यम से `index.html` सीधे खोलने पर PWA का पूरा अनुभव उपलब्ध नहीं होगा।

### बिल्ट-इन self-test चलाएँ

यह URL खोलें:

```text
http://localhost:4173/?selftest=1
```

## आर्किटेक्चर एक नज़र में

```mermaid
flowchart TD
    User[User in browser] --> UI[Habit Tracker interface]
    UI --> Store[(Browser IndexedDB / localStorage fallback)]
    UI --> Crypto[Web Crypto API for encrypted backups]
    UI --> Export[JSON, CSV and calendar exports]
    Worker[Service worker] --> Cache[(Cached app shell and assets)]
    Worker -->|Same-origin requests| Static[Static app files]
    UI --> Worker
```

आदतों के रिकॉर्ड ब्राउज़र स्टोरेज में ही रहते हैं। Service Worker ऐप के same-origin resources संभालता है, ताकि app shell कैश हो जाने के बाद इंटरफ़ेस लोड हो सके।

## टेस्ट सूट

इस repository में browser-backed unit tests और Playwright smoke tests शामिल हैं। इन्हें स्थानीय रूप से चलाने के लिए:

```sh
npm install --no-save --no-audit --no-fund playwright@1.56.1
npx playwright install chromium
node --test tests/unit.cjs tests/smoke.cjs
```

Linux CI runners पर Chromium की system dependencies इंस्टॉल करने के लिए यह चलाएँ:

```sh
npx playwright install --with-deps chromium
```

Browser suite में मुख्य navigation, habit management, backup और restore, themes, exports, responsive behavior, accessibility और offline app-shell behavior की जाँच शामिल है।

## परियोजना की फ़ाइलें

| फ़ाइल | उपयोग |
|---|---|
| `index.html` | Application shell और security policy |
| `src/app.js` | ऐप का मुख्य लॉजिक |
| `assets/css/styles.css` | UI styling और base themes |
| `src/bootstrap/theme.js` | शुरुआती theme initialization |
| `src/bootstrap/themes.js` | पहले से उपलब्ध theme palettes |
| `packs.js` | शुरुआती habit packs |
| `manifest.json` | PWA metadata |
| `sw.js` | Offline caching और updates |
| `tests/unit.cjs` | मुख्य लॉजिक के browser-backed unit tests |
| `tests/smoke.cjs` | Playwright end-to-end और PWA smoke tests |
| `CONTRIBUTING.md` | स्थानीय setup, test commands और योगदान संबंधी दिशा-निर्देश |
| `.github/workflows/ci.yaml` | Continuous integration checks |

## अपनी आदतों का बैकअप रखें

आपका डेटा ब्राउज़र में सेव होता है, किसी cloud account में नहीं।

बैकअप बनाने के लिए **Settings → Export JSON** चुनें। चाहें तो passphrase से export को एन्क्रिप्ट कर सकते हैं। Spreadsheet में इस्तेमाल के लिए CSV उपलब्ध है और `.ics` export को संगत calendar applications में इम्पोर्ट किया जा सकता है।

अपनी export फ़ाइल सुरक्षित जगह रखें। ब्राउज़र स्टोरेज साफ़ हो जाने के बाद, बैकअप के बिना ऐप आपका डेटा वापस नहीं ला सकता।

## योगदान करें

आपके योगदान का स्वागत है! Pull request खोलने से पहले [CONTRIBUTING.md](../../CONTRIBUTING.md) पढ़ें।

योगदान के लिए उपयोगी क्षेत्र:
- Browser-आधारित automated tests।
- Accessibility और keyboard navigation।
- Mobile usability और responsive layouts।
- Documentation और translations।
- Bug fixes और performance improvements।

[good first issue](https://github.com/ashutoshchopde/habit-tracker/labels/good%20first%20issue) लेबल वाले issue से शुरुआत करें, या तय फ़ॉर्म का उपयोग करके [बग रिपोर्ट](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=bug_report.yml) करें अथवा [नई सुविधा का सुझाव](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=feature_request.yml) दें। Pull request खोलने से पहले [CONTRIBUTING.md](../../CONTRIBUTING.md) पढ़ें।

## समुदाय

Feature ideas, सवाल और Habit Tracker इस्तेमाल करने के अनुभव साझा करने के लिए **Discussions** का उपयोग करें। ऐसे bugs जिन्हें दोहराया जा सकता है और जिन पर काम ट्रैक करना है, उनके लिए **Issues** का उपयोग करें।

- [Feature idea पर चर्चा शुरू करें](https://github.com/ashutoshchopde/habit-tracker/discussions/categories/ideas)
- [सवाल पूछें](https://github.com/ashutoshchopde/habit-tracker/discussions/categories/q-a)
- [बग रिपोर्ट करें](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=bug_report.yml)
- [ट्रैक किए जाने वाले issue के रूप में सुविधा का सुझाव दें](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=feature_request.yml)

**Ideas** और **Q&A** categories के discussion templates `.github/DISCUSSION_TEMPLATE/` में हैं। GitHub Discussions इस्तेमाल करने के लिए repository की **Settings → General → Features** में इसे पहले सक्षम करना होगा।

## आगे की योजना

जिन विचारों पर काम करने पर विचार किया जा रहा है:
- लंबी अवधि के habit analytics को और विस्तृत बनाना।
- साल भर की प्रगति के visualizations।
- Accessibility और keyboard navigation में सुधार।
- Browser automation tests को और व्यापक बनाना।
- Onboarding और documentation को बेहतर बनाना।

कोई सुझाव है? [Feature request खोलें](https://github.com/ashutoshchopde/habit-tracker/issues)।

## लाइसेंस

यह परियोजना [MIT License](../../LICENSE) के अंतर्गत लाइसेंस प्राप्त है।
