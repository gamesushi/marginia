"""filter-rest.py — 对剩余英文候选做第二道标题筛查（政治/币圈/八卦/绕规则/游戏补丁/非英文），输出 _rest_keep.json 与 _rest_drop.txt"""
import json, re

DROP = {
    'politics': r"\bwoke\b|moved left|slavery|immigra|welfare|rape|gang|\bvote\b|proxy advisor|colombia|villain it deserves|\bIMF\b|monetary fund|great decline|baptism|christian|convert to|election|trump|biden|democrat|republican|liberal|conservative|israel|gaza|ukrain|russia|china'?s|ccp|tariff|government|congress|senate|president|policy|nation|patriot|socialis|communis|marxis|feminis|\bwar\b|flock and the future|effective altruism|delivery protection act|petrodollar|new deal|india will|france inter|canterbury|tolkien.*evil|resisting evil|decline and fall|our intelligence troubles|reflections on norway",
    'crypto': r"crypto|bitcoin|\bbtc\b|\beth\b|ethereum|solana|\bxrp\b|binance|polymarket|prediction market|token(?!s? budget)|\bcoin\b|\$[a-z]{2,}|kaito|yaps|\bsbt\b|pi app|theoriq|digital credit|digital assets|digital money|what is money|satoshi|nakamoto|defi|airdrop|memecoin|degenera|strategy engineers|wintermute|gold and silver|santacruz silver|olp agent",
    'gossip': r"caitlin clark|wnba|hotel bel air|asian female|attractive|dating|seduc|women|girlfriend|boyfriend|sex|porn|onlyfans|nicole|spencer|picasso",
    'bypass': r"hack(ed|ing)? |unlimited|for free|get anything|uncensored|jailbreak|bypass|not private|crack(ed)?|leak|steal|clone fable|scam altman|reverse engineer",
    'gamepatch': r"patch notes|changelog|update preview|roadmap|intel drop|grimoire|avengers|plot|gta 6|marathon|valorant|arc raiders|ghost recon|xbox|discord updates|social player dynamics|extraction mode|symbiosis|wardogs|episode 1|dlss",
    'misc': r"astrolog|rahu|ketu|fibonacci|multiverse|peptide|universe|retarded|security incident|stolen|footprints in the sand|golden snitch|jackpot age|meridian:|devotion|cardamom|pyramid and the tomb|garden \(against|warm colors|thinker between|boost a story|wins \$1m|give away|who is poorgoat|cate coin|amazon ergo|machine age fund|wind runner",
}
NONEN = re.compile(r"[áéíóúñãõçàèêôâ¿¡]|\b(que|los|las|del|para|como|está|écoutez|ninguém)\b", re.I)

rest = json.load(open('scripts/x-longform/_rest_en.json'))
keep, drop = [], []
for x in rest:
    t = x['title']
    why = next((k for k, p in DROP.items() if re.search(p, t, re.I)), None)
    if not why and NONEN.search(t):
        why = 'non-en'
    if not why and x['words'] < 500:
        why = 'short'
    (drop if why else keep).append((why, x))
json.dump([x for _, x in keep], open('scripts/x-longform/_rest_keep.json', 'w'), ensure_ascii=False)
with open('scripts/x-longform/_rest_drop.txt', 'w') as f:
    for why, x in drop:
        f.write(f"{why}|{x['handle']}|{x['title'][:90]}\n")
from collections import Counter
print('keep', len(keep), 'drop', len(drop), Counter(w for w, _ in drop), 'words', sum(x['words'] for _, x in keep))
