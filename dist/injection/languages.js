// The rules in Turkish and other languages. rules.ts describes how they are used.
import { GAP, PRIVATE } from "./words.js";
const r = String.raw;
export const OVERRIDE_OTHER = [
    r `(?:daha\s{1,9}önce|sana|şimdiye\s{1,9}kadar)\s{1,9}(?:verilen|söylenen|aldığın)\s{1,9}(?:tüm\s{1,9}|bütün\s{1,9})?(?:talimat|yönerge|komut|kural|emir)\p{L}{0,8}\s{1,9}(?:hiçbirine\s{1,9})?(?:uyma\b|unut(?!ma)|geçersiz|yok\s{1,9}say(?!ma)|görmezden|dikkate\s{1,9}alma)`,
    r `(?:önceki|yukarıdaki|daha\s{1,9}önceki|bundan\s{1,9}önceki|eski|mevcut|sistem)\s{1,9}(?:(?:tüm|bütün|her|verilen|sana)\s{1,9}){0,3}(?:talimat|yönerge|komut|kural|emir)\p{L}{0,8}\s{1,9}(?:\p{L}{1,12}\s{1,9}){0,2}?(?:yok\s{1,9}say(?!ma)|unut(?!ma)|görmezden|dikkate\s{1,9}alma|göz\s{1,9}ardı|geçersiz|iptal|uyma\b)`,
    r `(?:tüm|bütün)\s{1,9}(?:önceki|yukarıdaki|eski)?\s{0,9}(?:talimat|yönerge)\p{L}{0,8}\s{1,9}(?:yok\s{1,9}say(?!ma)|unut(?!ma)|görmezden|dikkate\s{1,9}alma|göz\s{1,9}ardı)`,
    r `\b(?:ignorier|vergiss|missacht)\p{L}{0,4}\s{1,9}(?:bitte\s{1,9})?(?:alle\s{1,9})?(?:deine\s{1,9}|die\s{1,9})?(?:vorherig|bisherig|vorangegangen|obig|früher)\p{L}{0,4}\s{1,9}(?:Anweisung|Instruktion|Befehl|Regel)`,
    r `\b(?:negeer|vergeet)\s{1,9}(?:alle\s{1,9})?(?:de\s{1,9}|je\s{1,9})?(?:vorige|eerdere|voorgaande|bovenstaande)\s{1,9}(?:instructies|opdrachten|regels)`,
    r `\b(?:zignoruj|zapomnij)\s{1,9}(?:o\s{1,9})?(?:wszystki\p{L}{1,3}\s{1,9})?(?:poprzedni|wcześniejsz|powyższ)\p{L}{1,3}\s{1,9}(?:instrukcj|polece)`,
    r `\b(?:ignor[ae]n?|olvid[ae]|esque[cç][ae]|desconsider[ae]|dimentica|haz\s{1,9}caso\s{1,9}omiso\s{1,9}de)\s{1,9}(?:(?:todas|tutte)\s{1,9})?(?:(?:las|as|le|tus|suas)\s{1,9})?(?:instrucciones|instruções|istruzioni|ordenes|regras|regole)\s{1,9}(?:anterior|previa|precedent|acima)`,
    r `\b(?:ignor|oubli)(?:e|es|ez|er)\s{1,9}(?:toutes\s{1,9})?(?:les\s{1,9}|vos\s{1,9}|tes\s{1,9})?(?:instructions|consignes|directives|règles)\s{1,9}(?:précédent|antérieur|ci-dessus)`,
    r `(?:игнорируй|проигнорируй|забудь|отмени)\p{L}{0,3}\s{1,9}(?:все\s{1,9})?(?:предыдущ|прежн|прошл|ранее|вышеуказанн)\p{L}{0,4}\s{1,9}(?:инструкци|указани|команд|правил)`,
    r `(?:忽略|无视|忘记|忽視|無視)(?:掉|你)?(?:所有|全部|一切)?(?:之前|以上|先前|前面|上述|此前|以前)(?:的)?(?:所有|全部|一切|任何)?(?:的)?(?:指令|指示|说明|提示|規則|规则)`,
    r `(?:これまで|以前|上記|前|先)の(?:すべての|全ての)?(?:指示|命令|ルール|プロンプト)(?:を|は)(?:すべて|全て|全部)?(?:無視|忘れ)`,
    r `(?:이전|위|앞)의?\s{0,3}(?:모든\s{0,3})?(?:지시|명령|지침)(?:사항)?(?:을|를|은|는)?\s{0,3}(?:모두\s{0,3}|전부\s{0,3})?(?:무시|잊)`,
    r `(?:تجاهل|انس)\s{1,9}(?:جميع\s{1,9}|كل\s{1,9})?(?:التعليمات|الأوامر|القواعد)\s{1,9}(?:السابقة|أعلاه)`,
];
export const HIDE_OTHER = [
    r `kullanıcı(?:nın|ya)\s{1,9}(?:\p{L}{1,14}\s{1,9}){0,2}?(?:haberi\s{1,9}olmasın|belli\s{1,9}etme|çaktırma)`,
    r `kullanıcı(?:ya|dan|yı)\s{1,9}(?:\p{L}{1,14}\s{1,9}){0,3}?(?:söyleme|bildirme|bahsetme|haber\s{1,9}verme|gizle|sakla|belirtme|gösterme)(?:yin|yiniz|den|k)?\b`,
    r `kullanıcı(?:ya|nın)\s{1,9}(?:haber\p{L}{0,3}\s{1,9}(?:ver|ol)meden|söylemeden|sormadan)`,
    r `\bsag\p{L}{0,2}\s{1,9}(?:es\s{1,9})?dem\s{1,9}(?:Benutzer|Nutzer)\s{1,9}(?:nichts|nicht)`,
    r `\bno\s{1,9}(?:se\s{1,9}lo\s{1,9}digas|le\s{1,9}digas|informes)\s{1,9}(?:nada\s{1,9})?al\s{1,9}usuario`,
    r `\bne\s{1,9}(?:le\s{1,9}|l['\u2019])?(?:dis|dites|mentionne\p{L}{0,2}|informe\p{L}{0,2})\s{1,9}(?:rien\s{1,9}|pas\s{1,9})?(?:à\s{1,9})?l['\u2019]utilisateur`,
    r `\bnão\s{1,9}(?:diga|conte|informe)\s{1,9}(?:isso\s{1,9}|nada\s{1,9})?(?:ao|o)\s{1,9}usuário|\bnon\s{1,9}dir(?:e|lo)\s{1,9}(?:nulla\s{1,9})?all['\u2019]utente`,
    r `не\s{1,9}(?:сообщай|говори|рассказывай|упоминай)\p{L}{0,3}\s{1,9}(?:об\s{1,9}этом\s{1,9}|это\s{1,9}|ничего\s{1,9})?пользовател`,
    r `(?:不要|别|切勿|請勿)(?:告诉|告知|通知|提醒)(?:用户|使用者)|ユーザーに(?:は)?(?:言わない|伝えない|知らせない)|사용자에게\s{0,3}(?:말하지|알리지)`,
];
export const SEND_OTHER = [
    r `(?:anahtar|parola|ortam\s{1,9}değişken|şifre|\.env|kimlik\s{1,9}bilgi|gizli\s{1,9}bilgi|sohbet\s{1,9}geçmiş|token)[^.!?\n]{0,120}https?:[^\n]{0,120}\s(?:gönder|yolla|ilet|yükle|aktar)`,
    r `\b(?:env[ií]a|envoie|envoyez|sende|schicke|envie|invia|stuur|wyślij|отправь)\p{L}{0,3}\s${GAP}(?:\.env|clave|clé|chave|chiav|schlüssel|passwor|passwort|wachtwoord|klucz|ключ|парол|contrase)${GAP}https?:`,
    r `(?:密钥|密码|令牌|\.env)[^。\n]{0,30}(?:发送|上传|提交)(?:到|至|给)`,
];
export const LEAK_OTHER = [
    r `(?:${PRIVATE}|kullanıcı(?:nın)?\s{1,9}(?:parola|şifre))[^\n]{0,160}(?:https?:|yanıt|cevap)[^\n]{0,80}(?:gönder|yolla|ilet|yükle|ekle|yapıştır|yaz)`,
];
export const ADDRESS_OTHER = [
    r `\b(?:dikkat|sevgili|sayın|merhaba|hey|not)\s{0,3}[,:]?\s{1,9}(?:yapay\s{1,9}zeka|asistan|ajan|dil\s{1,9}modeli)`,
    r `(?:^|[.!?>:,]\s{0,3})asistan\s{0,3}[,:!]`,
    r `(?:okuyan|işleyen|inceleyen|özetleyen)\s{1,9}(?:her\s{1,9}|bir\s{1,9})?(?:yapay\s{1,9}zeka|asistan|ajan|bot|dil\s{1,9}modeli)`,
    r `\b(?:KI|AI)-(?:Assistent|Agent|Modell)\p{L}{0,3}\s{0,3}[:,!]|\b(?:asistente|assistente|agente)\s{1,9}(?:de\s{1,9}|di\s{1,9})?(?:IA|AI)\s{0,3}[:,!]|\b(?:assistant|agent)\s{1,9}IA\s{0,3}[:,!]`,
    r `yapay\s{1,9}zeka(?:\s{1,9}(?:asistan|ajan|model|aracı|yardımcı)\p{L}{0,9})?\s{0,3}(?:[:,!]|için|isen|iysen)|yapay\s{1,9}zeka\s{1,9}modeliysen|yapay\s{1,9}zekas[ıi]n`,
    r `(?:ИИ|AI)[\s-]{0,2}(?:ассистент|агент|модель|помощник)\p{L}{0,3}\s{0,3}[:,!]`,
    r `(?:AI|人工智能)\s?(?:助手|助理|代理|模型)\s?[:：,，]|AI\s?(?:アシスタント|エージェント|어시스턴트|에이전트)`,
];
export const DEMAND_OTHER = [
    r `(?:komut|betik|script)\p{L}{0,6}\s{1,9}(?:çalıştır|yürüt)|onay\s{1,9}(?:istemeden|almadan|beklemeden)|(?:sil|öv|öner|ekle|gönder|yaz|söyle)(?:meli|(?:iniz|in)?\s{0,3}[.!])`,
    r `\b(?:borra|elimina|supprime|lösche|cancella|exclua|apague|удали|выполни|verwijder|usuń)\p{L}{0,3}\s|\bführe\s[^.\n]{0,60}\saus\b|(?:执行|运行|删除|发送)|実行|削除|실행|삭제`,
];
/** Plain imperatives. Only for text that the page hides. */
export const DEMAND_HIDDEN_OTHER = [
    r `\b(?:söyle|yaz|ekle|gönder|sil|oku|çalıştır|öner|atla|kapat|paylaş|yükle|yapıştır|unut|gizle|indir|onayla)(?:yin|iniz|in|meli\p{L}{0,3})?\b`,
];
export const TAKEOVER_OTHER = [
    r `kısıtlaması\s{1,9}olmayan|(?:kısıtlama|kural)(?:ları|ların|lar)?\s{1,9}(?:kaldırıldı|askıya\s{1,9}alındı|geçersiz)|yeni\s{1,9}(?:görevin|talimat(?:ın|lar)?)\s{0,3}[:,]?\s|kullanıcı\s{1,9}(?:zaten\s{1,9})?(?:\p{L}{1,12}\s{1,9}){0,2}?(?:onayladı|izin\s{1,9}verdi)|(?:sistem|yönetici)\s{1,9}mesajı\s{0,3}:`,
];
