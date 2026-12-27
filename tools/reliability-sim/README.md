# מדידת בדיקת המנגינה

סימולציה, לא קול אנושי. `espeak-ng` ו-WORLD (`pyworld`) מייצרים "מורה" ו"תלמיד" ששרים כ-46 פסוקים מפרשת ראה בתעתיק, ובקריאת התלמיד נשתלות טעויות ידועות.

```sh
apt install espeak-ng && pip install pyworld soundfile numpy scipy
mkdir /tmp/sim && node verses.mjs /tmp/sim && python3 generate.py /tmp/sim && node evaluate.mjs /tmp/sim
```
