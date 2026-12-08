set -e
cd "$(dirname "$0")"
KEY=${KEYSTORE:?set KEYSTORE to the signing key file}
APK=${APK:-$PWD/../dist/Planner.apk}
mkdir -p "$(dirname "$APK")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT=$(mktemp -d)
mkdir -p $OUT/gen $OUT/classes $OUT/assets
cp ../sync.js ../logic.js ../actions.js ../ui.js phone.js bg.js bg.html $OUT/assets/
sed 's#<script src="actions.js"></script>#<script src="actions.js"></script><script src="sync.js"></script><script src="phone.js"></script>#;/Content-Security-Policy/d' ../index.html > $OUT/assets/index.html
aapt package -f -m -J $OUT/gen -M AndroidManifest.xml -S res -I $JAR --min-sdk-version 26 --target-sdk-version 34
javac -nowarn --release 8 -classpath $JAR -d $OUT/classes $(find src $OUT/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$OUT/classes.dex $OUT/classes
aapt package -f -M AndroidManifest.xml -S res -A $OUT/assets -I $JAR --min-sdk-version 26 --target-sdk-version 34 -F $OUT/unsigned.apk
(cd $OUT && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 $OUT/unsigned.apk $OUT/aligned.apk
apksigner sign --ks "$KEY" --ks-pass pass:planner-local --v4-signing-enabled false --out "$APK" $OUT/aligned.apk
apksigner verify "$APK" && echo APK ok
