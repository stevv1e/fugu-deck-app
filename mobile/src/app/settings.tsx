/** Настройки приложения: оформление и что защищает ключи на этом телефоне. */
import Constants from "expo-constants";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { versionLabel } from "@/core/version";
import { useClientExperience } from "@/state/clientExperience";
import { useServers } from "@/state/servers";
import { Btn, Card, Chip, Row, Screen, Txt } from "@/ui/kit";
import { SectionHeading } from "@/ui/SectionHeading";
import { THEMES, useTheme } from "@/ui/theme";

const STORAGE: Record<string, string> = {
  secure_enclave: "Secure Enclave — ключи в отдельном чипе iPhone",
  strongbox: "StrongBox — ключи в отдельном защищённом чипе",
  tee: "TEE — ключи в отдельной защищённой среде процессора",
  software: "Программные ключи в Keychain/Keystore",
};

export default function AppSettings() {
  const { p, setTheme } = useTheme();
  const { caps } = useServers();
  const { experience, setExperience } = useClientExperience();
  return (
    <Screen title="Настройки">
      <SectionHeading eyebrow="приложение" title="Ваш Fugu Deck" text="Оформление, рабочая оболочка, защита ключей и сведения о текущей сборке." />
      <Txt kind="label">интерфейс</Txt>
      <Card accent={experience === "client1" ? p.accent : undefined}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 5 }}>
            <Txt kind="h2">Client 1.0</Txt>
            <Txt kind="small">Основная рабочая оболочка поверх существующих чатов, проектов, моделей и терминалов. Все разделы доступны через навигацию и Ctrl+K; прежний интерфейс можно вернуть в любой момент.</Txt>
          </View>
          <Chip text={experience === "client1" ? "включён" : "выключен"} color={experience === "client1" ? p.ok : p.dim} />
        </Row>
        <Row gap={8}>
          <Btn small kind={experience === "client1" ? "primary" : "ghost"} title="Client 1.0" onPress={() => setExperience("client1")} style={{ flex: 1 }} />
          <Btn small kind={experience === "legacy" ? "primary" : "ghost"} title="Прежний" onPress={() => setExperience("legacy")} style={{ flex: 1 }} />
        </Row>
      </Card>

      <Txt kind="label">оформление</Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {THEMES.map((t) => {
          const on = t.id === p.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTheme(t.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{
                width: "47%",
                flexGrow: 1,
                backgroundColor: t.bg,
                borderWidth: on ? 2 : 1,
                borderColor: on ? t.accent : t.line2,
                borderRadius: t.radius,
                padding: 12,
                gap: 6,
              }}
            >
              <Row gap={5}>
                {[t.accent, t.accent2, t.warn].map((c) => (
                  <View key={c} style={{ width: 14, height: 14, backgroundColor: c, borderRadius: t.radius ? 7 : 0 }} />
                ))}
              </Row>
              <Txt style={{ color: t.text, fontWeight: "700" }}>{t.name}</Txt>
              <Txt style={{ color: t.dim, fontSize: 12 }}>{t.note}</Txt>
            </Pressable>
          );
        })}
      </View>

      <Txt kind="label">расширения</Txt>
      <Card accent={p.accent}>
        <Txt kind="h2">Git-модули</Txt>
        <Txt kind="small">Каталог, установка по commit, разрешения, offline-запуск и песочница.</Txt>
        <Btn small kind="ghost" title="Открыть модули" onPress={() => router.push("/modules")} style={{ alignSelf: "flex-start" }} />
      </Card>

      <Txt kind="label">безопасность телефона</Txt>
      <Card>
        {caps ? (
          <>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt style={{ flex: 1 }}>{STORAGE[caps.storage]}</Txt>
              <Chip text={caps.storage} color={caps.storage === "software" ? p.warn : p.ok} />
            </Row>
            <Txt kind="dim">Биометрия: {caps.biometry ? "есть — спрашивается на каждое подтверждение" : "не настроена"}</Txt>
            <Txt kind="dim">mTLS: {caps.mtls ? "поддерживается" : "недоступен в этой сборке"}</Txt>
            {caps.note ? <Txt kind="small">{caps.note}</Txt> : null}
          </>
        ) : (
          <Txt kind="dim">…</Txt>
        )}
      </Card>

      <Card>
        <Txt kind="label">о приложении</Txt>
        <Txt kind="dim" selectable>
          Fugu Deck {versionLabel(Constants.expoConfig?.version, Constants.expoConfig?.extra?.commit)} · протокол устройств v1
        </Txt>
        <Txt kind="small">
          Вход по ключу устройства (DPoP), подтверждения подписываются ключом с биометрией, сервер проверяется по отпечатку его ключа.
        </Txt>
      </Card>
    </Screen>
  );
}
