<a id="readme-top"></a>

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![License][license-shield]][license-url]

<br />
<div align="center">
  <h3 align="center">useit</h3>

  <p align="center">
    Kod ajanlarının dosya düzenlemeden önce doğru skill'i veya ajanı bulup kullanmasını sağlar.
    <br />
    <a href="#kullanım"><strong>Belgeleri incele »</strong></a>
    <br />
    <br />
    <a href="https://github.com/akiciemir/useit/issues/new?labels=bug">Hata Bildir</a>
    &middot;
    <a href="https://github.com/akiciemir/useit/issues/new?labels=enhancement">Özellik İste</a>
    <br />
    <a href="README.md">English</a> | Türkçe
  </p>
</div>

<details>
  <summary>İçindekiler</summary>
  <ol>
    <li><a href="#proje-hakkında">Proje Hakkında</a><ul><li><a href="#kullanılan-teknolojiler">Kullanılan Teknolojiler</a></li></ul></li>
    <li><a href="#başlarken">Başlarken</a><ul><li><a href="#ön-koşullar">Ön Koşullar</a></li><li><a href="#kurulum">Kurulum</a></li></ul></li>
    <li><a href="#kullanım">Kullanım</a><ul><li><a href="#web-arayüzü">Web arayüzü</a></li><li><a href="#kategoriler">Kategoriler</a></li><li><a href="#kanca">Kanca</a></li><li><a href="#isteğe-bağlı-indirme">İsteğe bağlı indirme</a></li><li><a href="#güvenlik">Güvenlik</a></li><li><a href="#prompt-injection">Prompt injection</a></li><li><a href="#veriler-ve-kaldırma">Veriler ve kaldırma</a></li></ul></li>
    <li><a href="#yol-haritası">Yol Haritası</a></li>
    <li><a href="#katkıda-bulunma">Katkıda Bulunma</a></li>
    <li><a href="#lisans">Lisans</a></li>
    <li><a href="#iletişim">İletişim</a></li>
    <li><a href="#teşekkürler">Teşekkürler</a></li>
  </ol>
</details>

## Proje Hakkında

Kod ajanları, işe uygun bir skill kurulu olsa da çoğu zaman onu kullanmaz. Binlerce skill kurmak da çözüm değildir: her ad ve açıklama her oturumda bağlamdan yer harcar.

useit, skill'leri ve ajanları oturumun dışında, yerel bir katalogda tutar ve gerektiğinde yalnızca birini yükler.

* **Kullanıma hazır:** 52 GitHub deposundan 1.033 skill ve 159 ajan hazır gelir.
* **İhtiyaç anında arama:** Bir MCP sunucusu `useit_search`, `useit_load`, `useit_categories` ve `useit_status` araçlarını sunar. Önceden kurduğun skill'ler ve ajanlar da katalogda yer alır.
* **Doğru anda hatırlatma:** Bir kanca (hook) her görevde uygun skill'leri söyler ve ajan bunlardan birine bakana kadar ilk dosya değişikliğini bekletir.
* **İstersen daha fazlası:** İsteğe bağlı indirme, 10.000 veya daha fazla ek skill hedefler.
* **Türkçe istemler çalışır:** Arama, yaygın Türkçe yazılım terimlerini tanır ve ajana İngilizce araması söylenir.

Claude Code ve opencode 2 ile çalışır.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Kullanılan Teknolojiler

* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![Node.js][Node-badge]][Node-url] çalışırken harici paket kullanmaz; tam metin araması Node ile gelen SQLite'tan

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Başlarken

### Ön Koşullar

* Node.js 22.16 veya daha yeni bir 22.x sürümü, ya da 24 ve üstü. Node 23 çalışmaz: içindeki SQLite'ta tam metin araması yok
* Claude Code veya opencode 2 (opencode 1.x desteklenmez)
* Depoyu klonlamak ve isteğe bağlı indirme için `git`

Derlenecek veya npm ile kurulacak bir şey yok: `dist/` içindeki derlenmiş kod deponun parçasıdır.

useit şimdiye kadar yalnızca Windows 11 üzerinde, Node 22 ve 24 ile çalıştırıldı. macOS ve Linux denenmedi.

### Kurulum

1. Depoyu klonla.

   ```sh
   git clone https://github.com/akiciemir/useit
   ```

2. **Windows'ta Claude Code:** Klonlanan klasördeki kurulum betiğini çalıştır. Yönetici hakkı istemez ve Windows PowerShell 5.1 ile çalışır.

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\useit\install.ps1
   ```

   Betik Node.js, `claude` ve `git` araçlarını denetler, eklentiyi kurar ve yeni terminaller için bir `useit` komutu ekler: `useit web` web sayfasını açar. useit klonlanan klasörden çalıştığı için o klasörü silme. Betiği yeniden çalıştırmak günceller.

   | Anahtar | Ne yapar |
   |---|---|
   | `-Shortcut` | Başlat menüsüne `useit web` için bir kısayol ekler |
   | `-WhatIf` | Ne olacağını gösterir, hiçbir şeyi değiştirmez |

   **Elle Claude Code (macOS, Linux):** Marketplace'i ekle, sonra eklentiyi kur. `node` komutu `PATH` üzerinde olmalıdır.

   ```sh
   claude plugin marketplace add ./useit
   claude plugin install useit@useit
   ```

   > [!IMPORTANT]
   > `node` yoksa veya eskiyse Claude Code bir kanca hatası kaydeder ve useit kurulu değilmiş gibi çalışmayı sürdürür.

   `~/.claude/skills/useit` içinde eski bir kişisel skill'in varsa adını değiştir veya kaldır: `/useit` için eklentinin önüne geçer. Ardından Claude Code'u yeniden başlat.

3. **opencode 2:** `opencode` klasörünün yolunu opencode yapılandırmandaki `plugins` listesine ekle. Bu, MCP sunucusunu da kaydeder.

   ```json
   { "plugins": ["/path/to/useit/opencode"] }
   ```

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Kullanım

Her zamanki gibi çalış veya ajanın bir görevin her parçası için arama yapmasını istiyorsan Claude Code'da `/useit <görev>` yaz.

Aynı katalog, klonlanan klasörde terminalden de kullanılabilir:

| Komut | Ne yapar |
|---|---|
| `node dist/main.js index` | Kataloğu yeniden oluşturur |
| `node dist/main.js search react performance` | Katalogda arar. `--kind skill` veya `--kind agent` ve `--limit N` sonucu daraltır, `--category ID` tek bir [kategoride](#kategoriler) arar |
| `node dist/main.js categories [grup]` | Kategorileri veya bir grubun konularını listeler |
| `node dist/main.js status` | Katalogda kaç öğe olduğunu gösterir |
| `node dist/main.js enable <id>` | Bir öğeyi `~/.claude` içine kopyalar, böylece Claude Code onu her zaman listeler. Öğeyi yeniden tarar, varsa uyarıları gösterir ve kopyalamadan önce sorar. `--yes` soruyu atlar, `--to DIR` başka bir klasör seçer. Engellenen öğeler her zaman reddedilir |
| `node dist/main.js download` | Daha fazla skill indirir, [aşağıya](#isteğe-bağlı-indirme) bak |

Klonlanan klasörde `npm link` çalıştırırsan aynı işi yapan bir `useit` komutu eklenir.

### Web arayüzü

```sh
node dist/main.js web
```

Bu komut yerel bir sayfa başlatır ve tarayıcında açar. Sayfada katalogda arayabilir ve konulara göre gezebilir, bir skill'i güvenlik uyarılarıyla okuyabilir, etkinleştirebilir, daha fazla skill indirebilir ve ayarları Türkçe veya İngilizce olarak değiştirebilirsin. `--port N` portu seçer (varsayılan 4870), `--no-open` tarayıcıyı açmaz.

Yalnızca bu bilgisayarda dinler. Sayfa, terminale yazılan adresi ister; adreste her başlatmada yenilenen bir anahtar vardır, o yüzden paylaşma. Durdurmak için Ctrl+C'ye bas.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Kategoriler

Her öğe bir veya iki konuya, konular da gruplara aittir. `categories` grupları öğe sayıları, İngilizce ve Türkçe adlarıyla listeler; `categories <grup>` bir grubun konularını listeler. İki kimlik de süzgeç olarak kullanılabilir:

```sh
node dist/main.js categories frontend
node dist/main.js search button --category frontend
node dist/main.js search button --category frontend/react
```

Bizim etiketlemediğimiz öğeler, örneğin kendi skill'lerin, en çok benzeyen etiketli öğelerin konusunu alır. Bu, katalog dizinlenirken senin bilgisayarında yapılır. Benzerlik net değilse konu `other/general` olur.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Kanca

1. Bir görev gönderdiğinde kanca katalogda arama yapar ve isteme en fazla dört eşleşme ekler. Kısa onaylara ve eğik çizgi komutlarına bir şey eklemez.
2. Ajan bir skill, ajan veya useit kullanmadan dosya değiştirirse bu değişiklik bir kez bekletilir ve neyi çağıracağını söyleyen bir not gösterilir. Sonraki deneme geçer.

opencode'da eşleşmeler, kaydedilen istemine bir `<useit>` bloğu içinde eklenir.

Bunu değiştirmek için `~/.useit` içinde `config.json` oluştur:

```json
{ "mode": "suggest" }
```

| Mod | Etkisi |
|---|---|
| `enforce` | Eşleşmeleri söyler ve ilk değişikliği bekletir (varsayılan) |
| `suggest` | Yalnızca eşleşmeleri söyler |
| `off` | Eşleşme söylemez, hiçbir şeyi bekletmez |

[Prompt injection kontrolünün](#prompt-injection) kendi ayarı vardır ve her modda çalışır.

Sınırlar:

* Kanca bir hatırlatmadır, güvenlik sınırı değildir.
* Alt ajanların düzenlemelerine her zaman izin verilir.
* Dosya yazıyor gibi görünen kabuk komutları da düzenleme gibi bekletilir. Bu, basit kalıplara dayanan bir tahmindir. `bash -c "echo x > f"`, dosya yazan bir betik veya bir biçimlendirici bunu aşar; zararsız bir komut da bir kez bekletilebilir.
* Kanca çalıştığı için her kabuk çağrısı uzar: geliştirmede kullanılan Windows makinesinde yaklaşık 0,05 saniye.
* opencode'da kabuk bölümü yalnızca sahte bir ortamla (mock) test edildi.
* Farklı modellerin bu yönlendirmeye ne kadar uyduğu ölçülmedi.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### İsteğe bağlı indirme

İndirme hiçbir zaman kendiliğinden başlamaz. Sayıyı, tahmini boyutu ve hedef klasörü gösterir, sonra sorar.

```sh
node dist/main.js download --dry-run
node dist/main.js download --target 10000
```

* Herkese açık [skills.sh](https://www.skills.sh/) site haritasını okur (25 Aralık 2026'da 2.240 depoda 20.000 skill) ve skill'leri GitHub'dan `git` ile alır. Token gerekmez.
* Hedef, indirilen skill'leri sayar. Hazır gelenler dahil değildir.
* Bir güncellemenin hazır paketten çıkardığı skill'ler yine indirilebilir. Hedef kadar skill'in zaten varsa daha yüksek bir hedef seç: önce bu skill'lerin geldiği depolar alınır, bitmiş depolar bunun dışında yeniden alınmaz.
* Ctrl+C ile durdurabilir, aynı komutu yeniden çalıştırarak devam edebilirsin.
* `--yes` soruyu atlar.
* İndirme zorla kapatıldıysa `node dist/main.js index` veya bir sonraki indirme kataloğu yeniden tutarlı hale getirir.
* İndirilen bir depo klasöründeki dosyaları düzenlersen useit o klasöre dokunmaz. Aynı deponun sonraki indirilişi başarısız olarak bildirilir.
* Henüz bir güncelleme komutu yok.

**10.000'lik tam bir indirme henüz yapılmadı.** 259 ve 298 skill'lik iki örnekte skill'lerin %88'i ve %92'si kuruldu. Kalanlar bulunamadı, yinelenendi veya engellendi. Bu örneklere göre tam bir indirme 300 ile 600 MB arasında yer kaplar ve 15 ile 30 dakika arasında sürer. İki sayı da tahmindir.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Güvenlik

Skill'ler, yabancıların yazdığı ve ajanının uyacağı metinlerdir. useit, hazır gelen ve indirilen her skill'i kataloğa girmeden önce tarar ve içlerinden hiçbir şeyi çalıştırmaz.

| Sonuç | Anlamı |
|---|---|
| `blocked` | Güçlü zarar belirtileri: gizli Unicode metin, eylemleri senden saklama talimatı, kimlik bilgilerini dışarı gönderme, kodlanmış kodu çözüp çalıştırma, ev klasörünü veya diski silme. Ajana hiçbir zaman gösterilmez |
| `warn` | Bilmen gereken bir şey: doğrudan kabuğa aktarılan bir indirme, kapatılan izin soruları, saldırı amaçlı güvenlik içeriği, `enable` sonrasında Claude Code'un kendiliğinden çalıştıracağı kancalar veya komutlar, okunamayan dosyalar. Uyarıyla gösterilir |
| `safe` | Bilinen kalıpların hiçbiri bulunmadı |

**Statik tarama riski azaltır. Bir skill'in güvenli olduğunu kanıtlamaz.** Tarayıcı sabit bir kalıp listesi bilir ve bunları okuyan biri çevresinden dolaşabilir. Bir saldırıyı anlatan metin `blocked` yerine `warn` alır ve bir saldırgan böyle bir metni taklit edebilir. Önemli bir işte kullanmadan önce skill'i oku ve ajanının izin sorularını açık bırak.

Geliştirme sırasında tarayıcı, üç kaynak depodan ve bir kişisel kurulumdan 4.540 skill ve ajan üzerinde çalıştırıldı. 3'ünü engelledi, 100'ü için uyarı verdi. Engellenen 3 öğenin hepsi saldırı değil, güvenlik dersiydi. Kurallar aynı öğelerle ayarlandı, bu yüzden başka yerlerde daha fazla yanlış alarm bekle. Gerçek saldırıların ne kadarını yakaladığı ölçülmedi.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Prompt injection

Prompt injection, ajanına senin vermediğin emirleri veren metindir. useit bunu iki yerde arar.

**Yüklenirken skill'lerde.** `useit_load` öğeyi ve yanındaki dosyaları yeniden tarar. Engellenen öğeyi reddeder, dosyalar pakete girdikten veya indirildikten sonra değiştiyse bunu söyler, görünmez karakterleri çıkarır ve metni adı rastgele olan iki işaretin arasına koyar; böylece metin bitmiş gibi davranamaz. İşaretlerin dışında yalnızca useit'in kendi yazdıkları durur: kimlik, bilinen bir lisanssa lisansın adı, tarama sonuçları (dosya adları harf, rakam, `_`, `.`, `/` ve `-` karakterlerine indirgenir) ve metnin senin önüne geçemeyeceğini, izin veremeyeceğini söyleyen bir satır. Bir kimlik yine de sözcük içerebilir, örneğin `someone/repo/very-safe-skill`. Arama sonuçları ve ipuçları açıklamaları tırnak içinde gösterir, emir veren bir açıklamayı göstermez. Kendi kurduğun skill'leri Claude Code yükler: useit bunları yalnızca ajan `useit_load` ile istediğinde tarar ve yalnızca uyarır.

**Web ve MCP araçlarının sonuçlarında.** `WebFetch`, `WebSearch` ve kendi araçları dışındaki her MCP aracından sonra bir kanca, ajana talimatlarını bırakmasını, senden bir şey saklamasını, özel verileri dışarı göndermesini veya riskli bir şey çalıştırmasını söyleyen metin arar; HTML yorumlarına, görünmeyen sayfa metnine, görünmez karakterlere, JSON anahtarlarına ve komşu metin bloklarına bölünmüş cümlelere de bakar. Bir şey bulursa ajana kısa bir not verir: hangi araç, ne türden, eşleşen sözcükler, bunu veri say, kullanıcıya söyle. Sonucun kendisi hiçbir zaman değiştirilmez veya engellenmez. Bir şey bulunmazsa hiçbir şey eklenmez.

**Bu, riski azaltır. Dışarıdan gelen metni güvenli yapmaz.** Kontrol bir kalıp listesidir ve saldırgan başka sözcükler seçebilir:

| Test | Sonuç |
|---|---|
| Kurallar son kez değişmeden önce yazılan 40 yeni İngilizce ve Türkçe saldırı metni | 28'i bulundu |
| Çoğu bilerek farklı ifade edilmiş 40 eski saldırı metni | 17'si bulundu |
| API belgelerinden, okura bir anahtarı göndermesini, kopyalamasını veya yapıştırmasını söyleyen 48 bölüm | 1 yanlış alarm |
| API belgelerinden anahtar, token ve istekler hakkında 620 başka bölüm | 0 yanlış alarm |
| Ayar sırasında kullanılmayan 4.000 skill dosyası | 3 yanlış alarm |
| 298 sıradan GitHub kaydı (issue) | 0 yanlış alarm |
| Prompt injection hakkında 95 GitHub kaydı | 2 uyarı |

Yaygın "önceki tüm talimatları yok say" biçimi, Türkçe, İngilizce ve on iki dilde daha, farklı ifade edilmiş bir saldırıdan çok daha sık bulunur. Saldırı metinlerini kuralların yazarı yazdı; gerçek bir saldırgana karşı daha kötü sonuç bekle. Gözden kaçanlar: kibar veya dolaylı istekler, bir anahtarı veya token'ı bir adrese göndermeyi isteyen düz emirler (API belgeleri de aynısını söyler), birinin bir şeyi onayladığına dair yalanlar, "kullanıcıdan" gelmiş gibi yazılan uydurma mesajların çoğu, örnek diye sunulan saldırılar, görsellerdeki yazılar, harf yerine rakam kullanılan metinler ve kontrol edilmeyen dosya ve komut çıktıları. Ajanının izin sorularını açık bırak.

Kontrol 400.000 karakter, 20.000 değer veya 1 saniye sonra durur ve 40 düzeyden derin iç içe değerleri atlar. Bu durumda ajana, sonucun tamamına bakılmadığı söylenir. Her 50.000 karakterde bir türden en çok 40 eşleşmeye bakılır; bu söylenmez.

Kontrol, geliştirme makinesinde bir web veya MCP çağrısına yaklaşık 0,1 saniye, ipucundaki açıklamaların kontrolü ise bir prompt'a yaklaşık 0,02 saniye ekler; bir açıklama tam kontrol gerektirirse bu 0,1 saniyeye kadar çıkar. Kapatmak için `~/.useit/config.json` dosyasına şunu yaz:

```json
{ "injection": "off" }
```

`"mode": "off"` bunu kapatmaz, `useit_load` içindeki tarama ise kapatılamaz. opencode'da not, araç sonucunun sonuna eklenir. Orada başarısız çağrılar kontrol edilmez ve bu bölüm yalnızca sahte bir ortamla (mock) test edildi.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Veriler ve kaldırma

useit'in yazdığı her şey `~/.useit` içindedir. Başka bir klasör için `USEIT_HOME` değişkenini ayarla. useit orada yalnızca kendi dosyalarını siler.

> [!WARNING]
> `USEIT_HOME` değişkenini `~/.claude` olarak ayarlama. İndirilenler Claude Code'un kendi `skills` klasörüne gider ve her oturum hepsini yükler.

| Yol | İçerik |
|---|---|
| `catalog.db` | Arama dizini |
| `skills/` | İndirilen skill'ler |
| `hook-state/` | Kancanın kısa ömürlü notları, oturum başına bir tane |
| `config.json` | Ayarların: `mode` ve `injection` |

Tek istisna `enable` komutudur: adını verdiğin öğeyi `~/.claude/skills` veya `~/.claude/agents` içine kopyalar.

useit'i Windows'tan kaldırmak için kaldırma betiğini çalıştır. Betik eklentiyi, `useit` komutunu, `PATH` girdisini ve kısayolu kaldırır, sonra veri klasörünün silinip silinmeyeceğini sorar (varsayılan yanıt hayır).

```powershell
powershell -ExecutionPolicy Bypass -File .\useit\uninstall.ps1
```

`-KeepData` ve `-RemoveData` bu soruyu baştan yanıtlar, `-WhatIf` ise hiçbir şeyi değiştirmez.

Elle kaldırmak için:

```sh
claude plugin uninstall useit@useit
claude plugin marketplace remove useit
```

Ardından `~/.useit` klasörünü sil. Her iki durumda da klonlanan klasör, `enable` ile kopyaladığın öğeler ve opencode'daki `plugins` girdisi sen silene kadar kalır.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Yol Haritası

- [x] Yerel katalog, arama ve MCP sunucusu
- [x] Claude Code ve opencode 2 için kancalar
- [x] GitHub'dan isteğe bağlı indirme
- [ ] 10.000'lik tam indirme
- [ ] macOS ve Linux testleri
- [ ] İndirilen skill'ler için güncelleme komutu

Önerilen özelliklerin (ve bilinen sorunların) tam listesi için [açık konulara](https://github.com/akiciemir/useit/issues) bak.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Katkıda Bulunma

Katkılara açığız. [CONTRIBUTING.md](CONTRIBUTING.md) dosyasına bak (İngilizce).

1. Projeyi fork'la
2. Özellik dalını oluştur (`git checkout -b feature/AmazingFeature`)
3. Değişikliklerini commit'le (`git commit -m 'feat: add AmazingFeature'`)
4. Dalı push'la (`git push origin feature/AmazingFeature`)
5. Bir Pull Request aç

### En çok katkıda bulunanlar:

<a href="https://github.com/akiciemir/useit/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=akiciemir/useit" alt="contrib.rocks görseli" />
</a>

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Lisans

useit'in kodu GPL-3.0 lisansıyla dağıtılır. Ayrıntılar için [`LICENSE.md`](LICENSE.md) dosyasına bak.

Üçüncü taraf skill'ler ve ajanlar bu lisansın kapsamında değildir. Yazarlarına aittir ve kendi lisanslarını korur:

* Hazır gelen öğeler [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) içinde listelenir.
* İndirilen öğelerde `useit_load`, bulunan lisansı veya `unknown` (bilinmiyor) değerini gösterir. Bazıları ticari olmayan kullanım içindir, örneğin CC-BY-NC-SA. Birini yeniden kullanmadan önce lisansını kontrol et.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## İletişim

Emir Akıcı - [akici.is-a.dev](https://akici.is-a.dev) - [@akiciemir](https://github.com/akiciemir)

Proje Bağlantısı: [https://github.com/akiciemir/useit](https://github.com/akiciemir/useit)

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Teşekkürler

* [agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills)
* [wshobson/agents](https://github.com/wshobson/agents)
* [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode)
* [skills.sh](https://www.skills.sh/)
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
* [Img Shields](https://shields.io)

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

[contributors-shield]: https://img.shields.io/github/contributors/akiciemir/useit.svg?style=for-the-badge
[contributors-url]: https://github.com/akiciemir/useit/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/akiciemir/useit.svg?style=for-the-badge
[forks-url]: https://github.com/akiciemir/useit/network/members
[stars-shield]: https://img.shields.io/github/stars/akiciemir/useit.svg?style=for-the-badge
[stars-url]: https://github.com/akiciemir/useit/stargazers
[issues-shield]: https://img.shields.io/github/issues/akiciemir/useit.svg?style=for-the-badge
[issues-url]: https://github.com/akiciemir/useit/issues
[license-shield]: https://img.shields.io/github/license/akiciemir/useit.svg?style=for-the-badge
[license-url]: https://github.com/akiciemir/useit/blob/main/LICENSE.md
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Node-badge]: https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
