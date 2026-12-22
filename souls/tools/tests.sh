#!/usr/bin/env bash
# tests.sh — все автотесты четырьмя независимыми частями сразу, у каждой своё сохранение. Итог — сумма частей; часть без строки «ТЕСТЫ» считается провалом
cd "$(dirname "$0")/.."; D=$(mktemp -d)
L=(numbers,telegraph,damage,iframes,parry,block,stamina,poise,backstab,heal rest,echo,twice,levels,gates,saves,binds,cliff,water,cutdeath,camera lockon,weapons avoid)
all=$(grep -oP '\["numbers".*?\]' game/dev/tests.gd | tr -d '[]" ' | tr , '\n' | sort); got=$(printf '%s\n' "${L[@]}" | tr , '\n' | sort)
[ "$all" = "$got" ] || { echo "список частей разошёлся с tests.gd:"; diff <(echo "$all") <(echo "$got"); exit 2; }
for i in "${!L[@]}"; do (s=$SECONDS; TMO=${TMO:-600} tools/run.sh cpu --fixed-fps 60 -- --nomenu --slot=b_t$i --bot=tests --only=${L[$i]} > $D/$i 2>&1; echo $((SECONDS-s)) > $D/t$i) & done; wait
p=0; b=0
for i in "${!L[@]}"; do r=$(grep '^ТЕСТЫ' $D/$i); echo "[$(cat $D/t$i) с] ${L[$i]}: ${r:-НЕ ДОШЛИ ДО КОНЦА}"
 [ -n "$r" ] && { p=$((p+$(echo "$r"|grep -oP 'прошло \K\d+'))); b=$((b+$(echo "$r"|grep -oP 'провалено \K\d+'))); } || b=$((b+1)); grep -E '^ +НЕТ|ERROR' $D/$i; done
echo "ВСЕГО: прошло $p, провалено $b, ошибок в логе $(cat $D/[0-9]|grep -c ERROR)"; [ $b = 0 ]
