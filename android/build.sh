set -e
cd "$(dirname "$0")"
KEY=${KEYSTORE:?set KEYSTORE to the signing key file}
APK=${APK:-$PWD/../dist/Planner.apk}
mkdir -p "$(dirname "$APK")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT=$(mktemp -d)
mkdir -p $OUT/gen $OUT/classes $OUT/assets
cp ../drinks.js ../career.js ../goals.js ../sleep.js ../graphs.js ../money.js ../foods.js ../body.js ../journal.js ../sync.js ../logic.js ../actions.js ../ui.js phone.js bg.js bg.html $OUT/assets/
sed 's#<script src="actions.js"></script>#<script src="actions.js"></script><script src="sync.js"></script><script src="phone.js"></script>#;/Content-Security-Policy/d' ../index.html > $OUT/assets/index.html
openssl pkcs12 -in "$KEY" -passin pass:planner-local -nokeys | openssl x509 -pubkey -noout | openssl pkey -pubin -outform DER -out $OUT/screens.pub
cp $OUT/screens.pub $OUT/assets/
aapt package -f -m -J $OUT/gen -M AndroidManifest.xml -S res -I $JAR --min-sdk-version 26 --target-sdk-version 34
# The watch link needs the Android 14 platform to compile. Without it, build with a stand-in (local checks only).
SOURCES=$(find src $OUT/gen -name '*.java')
if [ -z "$PLATFORM_JAR" ]; then
  [ -z "$CI" ] || { echo "PLATFORM_JAR is not set"; exit 1; }
  SOURCES="$(echo "$SOURCES" | grep -v '/Health.java') stub/Health.java"
fi
javac -nowarn --release 8 -classpath "${PLATFORM_JAR:-$JAR}" -d $OUT/classes $SOURCES 2>$OUT/javac.log || {
  cat $OUT/javac.log; grep 'error:' $OUT/javac.log | sed 's/^/::error::/'; exit 1; }
dalvik-exchange --dex --min-sdk-version=26 --output=$OUT/classes.dex $OUT/classes
aapt package -f -M AndroidManifest.xml -S res -A $OUT/assets -I $JAR --min-sdk-version 26 --target-sdk-version 34 -F $OUT/unsigned.apk
(cd $OUT && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 $OUT/unsigned.apk $OUT/aligned.apk
apksigner sign --ks "$KEY" --ks-pass pass:planner-local --v4-signing-enabled false --out "$APK" $OUT/aligned.apk
apksigner verify "$APK" && echo APK ok
# The signed screen bundle that installed apps download by themselves.
DIST=$(dirname "$APK")
VERSION=$(sed -n 's/.*versionCode="\([0-9]*\)".*/\1/p' AndroidManifest.xml)
node bundle.js $OUT/assets "$VERSION" "$DIST/screens.json"
openssl pkcs12 -in "$KEY" -passin pass:planner-local -nocerts -nodes | openssl dgst -sha256 -sign /dev/stdin -out "$DIST/screens.sig" "$DIST/screens.json"
openssl dgst -sha256 -verify <(openssl pkey -pubin -inform DER -in $OUT/screens.pub) -signature "$DIST/screens.sig" "$DIST/screens.json"
