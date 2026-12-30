// Folded Turkish stem: English search terms, "|" between alternatives. Empty means a filler word.
export const TERMS = `
veritaban: database|sql
veri: data
sorgu: query|sql
tablo: table
indeks: index
sema: schema
goc: migration
tasi: migration|move
yedek: backup
onbellek: cache|caching
kuyruk: queue
sunucu: server|backend
istemci: client
ag: network|networking
baglanti: connection
baglan: connect
istek: request
yanit: response
uc nokta: endpoint
kimlik dogrula: authentication|auth
yetki: authorization|permission
giris: login|auth
oturum: session|login
parola: password
sifre: password|encryption
sifrele: encryption
anahtar: key
guven: security|trust
guvenlik: security
guvenlik acig: vulnerability|security
zafiyet: vulnerability
sizma: penetration|pentest
saldiri: attack
zararli: malware
denetle: audit
denetim: audit
kullanici: user
arayuz: interface|ui
on yuz: frontend
arka uc: backend
arka plan: background
tasarim: design
tasarla: design
sayfa: page
site: website
internet site: website
web site: website
duyarli: responsive
renk: color
yazi tip: font|typography
simge: icon
ikon: icon
resim: image
gorsel: image|visual
goruntu: image|video
gorsellestir: visualization|chart
grafik: chart|graph
cizelge: chart
cizim: drawing
diyagram: diagram
animasyon: animation
canlandir: animation
gecis: transition
buton: button
dugme: button
form: form
menu: menu
karanlik: dark
koyu tema: dark mode|theme
tema: theme
erisilebilir: accessibility|a11y
kullanilabilir: usability|ux
ceviri: translation|localization
cevir: translate|convert
yerellestir: localization|i18n
dil: language
bilesen: component
degisken: variable
fonksiyon: function
islev: function
sinif: class
nesne: object
dizi: array
dongu: loop
kutuphane: library
bagimlilik: dependency|dependencies
paket: package
surum: release|version
modul: module
eklenti: plugin|extension
uzanti: extension
kod: code
kod incele: code review
incele: review
gozden gecir: review
yeniden duzenle: refactor|refactoring
sadelestir: simplify|refactor
temizle: clean|cleanup
iyilestir: improve|optimize
gelistir: develop|development
yazilim: software
uygulama: app|application
mobil: mobile
masaustu: desktop
oyun: game
mimari: architecture
yapi: structure
desen: pattern
hata: bug|error|debug
hata ayikla: debug|debugging
ayikla: debug
duzelt: fix
coz: solve|fix
sorun: problem|issue
cokme: crash
performans: performance
basarim: performance
hiz: performance|speed
hizlandir: performance|optimize
yavas: slow|performance
optimizasyon: optimization
bellek: memory
hafiza: memory
sizinti: leak
test: test|testing
birim test: unit test
sina: test
dogrula: verify|validation
kapsam: coverage
otomatik: automation|automated
otomasyon: automation
otomatiklestir: automation
derle: build|compile
yayinla: deploy|release|publish
yayin: release|deploy
dagit: deploy|deployment
dagitim: deployment
kur: install|setup
kurulum: installation|setup
yapilandir: configuration|configure
ayar: settings|configuration
konteyner: container|docker
bulut: cloud
izle: monitoring|watch
izleme: monitoring
gunluk: log|logging
gunlukle: logging
kayit: log|record
olcekle: scaling|scalability
altyapi: infrastructure
zamanla: schedule|cron
betik: script
komut: command
komut satir: cli|command line
kabuk: shell
dosya: file
klasor: folder|directory
belge: documentation|document
belgele: documentation
dokumantasyon: documentation|docs
dokuman: documentation|document
yorum: comment
ozet: summary
ozetle: summarize|summary
rapor: report
sunum: presentation|slides
slayt: slides|presentation
makale: article
blog: blog
icerik: content
metin: text
yazar: author
arama: search
arama motor: seo|search engine
kazi: scraping
veri kazi: scraping|scraper
tarayici: browser
yapay zeka: ai|llm
makine ogren: machine learning
derin ogren: deep learning
model: model
egit: training
ajan: agent
yetenek: skill
istem: prompt
odeme: payment|billing
fatura: invoice|billing
eposta: email
e posta: email
bildirim: notification
pazarlama: marketing
reklam: ads|advertising
musteri: customer
satis: sales
hesapla: calculate
matematik: math
analiz: analysis
cozumle: analyze|analysis
arastir: research
plan: plan|planning
planla: plan|planning
fikir: brainstorming|idea
beyin firtina: brainstorming
gorev: task
proje: project
depo: repository
dal: branch
birlestir: merge
cakisma: conflict
surum kontrol: git|version control
es zamanli: concurrency|concurrent
eszamanli: concurrency|concurrent
asenkron: async
is parcacig: thread|threading
is akis: workflow
gercek zamanli: realtime|websocket
donanim: hardware
gomulu: embedded
ses: audio|voice
muzik: music
fotograf: photo|image
harita: map
takvim: calendar
tablola: spreadsheet
ogren: learning
ogret: teaching
acikla: explain
yap: 
et: 
ol: 
iste: 
istiyor: 
yaz: write
olustur: create
hazirla: create
ekle: add
sil: delete
kaldir: remove
degistir: change
guncelle: update
bak: 
kullan: 
calis: 
ver: 
goster: show
sahne: scene
isik: light|lighting
golge: shadow
boyut: size
uc boyut: 3d|three.js
acilis sayfa: landing page
acilis: landing|startup
mesaj: message
cikar: extract
kontrol: check
elestir: critique|roast
fikr: brainstorming|idea
excel: excel|xlsx|spreadsheet
kaydir: scroll
kapan: close
dondur: convert
donustur: convert
sikistir: compress
yukle: upload|install
indir: download
sinav: exam|test
devre: circuit
sozluk: glossary|dictionary
liste: list
filtre: filter
sirala: sort
`;

// Loanwords that take Turkish suffixes, and English words a Turkish stem would swallow.
export const LOANS = `api backend frontend component commit deploy bug server client docker script endpoint token hook
plugin workflow pipeline container framework database query migration branch repo issue release build cache log
login prompt agent skill chatbot dashboard landing layout widget template theme icon font video pdf
android ios linux windows python php javascript typescript react rust java kotlin swift laravel django flask
node css html sql git github kubernetes terraform aws azure cloudflare seo email crash refactor debug
edit ollama edm bag silent silence`;

export const STOP = `a an and are as at be been but by can could did do does doing don for from get give got had has have
he her him his how i if in into is it its just let like ll make me my need no not now of ok on one or our out over
please s she should so some t that the their them then there these they this those to too up us use used using ve
very want was we were what when where which while who why will with would yes you your also any all more most
about after before only same than re d m thing things something hello hi thanks thank help
bir bu su o ve ile de da ki mi mu ben sen biz siz onlar bana sana beni seni bize size bunu sunu onu bunun onun
benim senin bizim sizin icin gibi gore kadar daha en cok az var yok ama fakat ancak veya ya yani cunku eger ise
hem her hic hep bazi tum butun baska diger ayni boyle soyle nasil neden nicin niye ne nerede hangi kim kac simdi
sonra once bile sadece yalnizca lutfen lazim gerek gerekiyor gereken olan olarak olsun olur oldu et eder ediyor
misin musun misiniz tamam evet hayir merhaba selam tesekkur sey seyi seyler zaman uzerinde uzerine icinde icine
tekrar yeni iyi guzel tam hemen artik yine kendi suan suanki`;

export const ALIASES = new Map<string, string[]>([
  ["c#", ["csharp", "dotnet"]],
  ["c++", ["cpp"]],
  [".net", ["dotnet"]],
  ["f#", ["fsharp"]],
]);
