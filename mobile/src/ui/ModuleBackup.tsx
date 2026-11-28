import { useState } from "react";
import { Platform } from "react-native";

import { decryptBackup, encryptBackup, isEncryptedBackup, parseBackup, serializeBackup } from "@/core/backup";
import type { InstalledModule } from "@/core/modules";
import type { ModuleSyncEntry } from "@/core/moduleSync";
import { pickText, saveText } from "@/platform/pick";
import { recordModuleEvent } from "@/platform/moduleAudit";
import { useServers } from "@/state/servers";
import { useModuleSync } from "@/state/moduleSync";
import { Btn, Card, Chip, errText, Field, Notice, Row, Txt } from "@/ui/kit";
import { useTheme } from "@/ui/theme";

async function exportText(name: string, text: string): Promise<boolean> {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  return saveText(name, "application/json", text);
}

function moduleVersion(entry: ModuleSyncEntry): string {
  if (!entry.module) return "модуль удалён";
  return `${entry.module.manifest.name} · ${entry.module.manifest.version} · ${entry.module.enabled ? "включён" : "выключен"}`;
}

export function ModuleBackup({ installed, onImport }: { installed: InstalledModule[]; onImport(items: InstalledModule[]): Promise<void> }) {
  const { p } = useTheme();
  const { servers, api } = useServers();
  const { statuses, enable, disable, changePassphrase, syncNow, resolve } = useModuleSync();
  const connected = servers.filter((server) => server.device);
  const [sid, setSid] = useState("");
  const selected = connected.find((server) => server.id === sid) || connected[0];
  const status = selected ? statuses[selected.id] : undefined;
  const automatic = !!status?.state?.auto;
  const conflicts = status?.result?.conflicts || status?.state?.conflicts || [];
  const [passphrase, setPassphrase] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const run = async (tag: string, action: () => Promise<void>) => {
    setBusy(tag); setError(""); setNote("");
    try { await action(); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };
  const merge = async (items: InstalledModule[]) => {
    const merged = [...installed];
    for (const item of items) {
      const at = merged.findIndex((current) => current.manifest.id === item.manifest.id);
      if (at >= 0) merged[at] = item; else merged.push(item);
    }
    await onImport(merged);
    await recordModuleEvent({ module: "standalone", action: "import", ok: true, details: `${items.length} модулей` });
    setNote(`Импортировано модулей: ${items.length}. API-ключи и устройства в копию не входят.`);
  };
  const encrypted = async () => {
    if (passphrase.length < 10) throw new Error("Введите парольную фразу не короче 10 символов");
    return encryptBackup(installed, passphrase);
  };

  return <>
    <Card accent={p.accent}>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}><Txt kind="h2">Автономность и перенос</Txt><Chip text="без API-ключей" color={p.ok} /></Row>
      <Txt kind="small">Экспорт содержит манифесты, код и источники установленных модулей. Серверы, ключи устройств, GitHub tokens и ключи моделей не экспортируются.</Txt>
    </Card>
    {error ? <Notice text={error} /> : null}
    {note ? <Notice kind="ok" text={note} /> : null}
    <Card>
      <Txt kind="h2">Файл резервной копии</Txt>
      <Field label="Парольная фраза для E2EE (не сохраняется)" value={passphrase} onChangeText={setPassphrase} secureTextEntry hint="Минимум 10 символов. Для автоматического режима устройство сохраняет только ключ в защищённом хранилище ОС." />
      <Row style={{ flexWrap: "wrap" }}>
        <Btn small kind="ghost" title="Экспорт JSON" busy={busy === "plain"} onPress={() => run("plain", async () => { await exportText("fugu-modules.json", serializeBackup(installed)); setNote("Открытая копия JSON создана."); })} />
        <Btn small title="Экспорт E2EE" busy={busy === "encrypted"} onPress={() => run("encrypted", async () => { await exportText("fugu-modules-e2ee.json", await encrypted()); setNote("Зашифрованная копия создана."); })} />
        <Btn small kind="ghost" title="Импорт файла" busy={busy === "import"} onPress={() => run("import", async () => {
          const file = await pickText(8_000_000);
          if (!file) return;
          const items = isEncryptedBackup(file.text) ? await decryptBackup(file.text, passphrase) : parseBackup(file.text);
          await merge(items);
        })} />
      </Row>
    </Card>
    <Card accent={conflicts.length ? p.warn : automatic ? p.ok : undefined}>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <Txt kind="h2">Автоматическая E2EE</Txt>
        <Chip text={conflicts.length ? `конфликтов: ${conflicts.length}` : automatic ? "включена" : "выключена"} color={conflicts.length ? p.warn : automatic ? p.ok : p.dim} />
      </Row>
      <Txt kind="small">Изменения ставятся в локальную очередь и отправляются при сети, запуске и возвращении в приложение. Сервер видит зашифрованный конверт, ревизию и время, но не код, названия или ID модулей.</Txt>
      {connected.length > 1 ? <Row style={{ flexWrap: "wrap" }}>{connected.map((server) => <Btn key={server.id} small kind={selected?.id === server.id ? "primary" : "ghost"} title={server.name} onPress={() => setSid(server.id)} />)}</Row> : null}
      {selected ? <>
        <Txt kind="mono">{selected.name} · {selected.device?.user.username}</Txt>
        <Txt kind="small">Очередь: {status?.state?.pending.length || 0} · ревизия: {status?.result?.revision ?? status?.state?.remoteRevision ?? 0}. Проверка каждые 45 секунд в активном приложении.</Txt>
        {status?.error ? <Notice kind="warn" text={status.error} /> : null}
        <Row style={{ flexWrap: "wrap" }}>
          <Btn small title={automatic ? "Разблокировать фразой" : "Включить автоматически"} busy={busy === "enable"} disabled={!passphrase} onPress={() => run("enable", async () => {
            if (!selected) return;
            const result = await enable(selected, passphrase);
            setPassphrase("");
            setNote(result.conflicts.length ? "Синхронизация включена. Разрешите конфликты версий." : "Автоматическая синхронизация включена.");
          })} />
          <Btn small kind="ghost" title="Синхронизировать" busy={busy === "sync"} disabled={!automatic} onPress={() => run("sync", async () => {
            if (!selected) return;
            const result = await syncNow(selected);
            setNote(result.conflicts.length ? "Нужен выбор версии конфликтующих модулей." : "Изменения синхронизированы.");
          })} />
          <Btn small kind="ghost" title="Выключить" busy={busy === "disable"} disabled={!automatic} onPress={() => run("disable", async () => {
            if (!selected) return;
            await disable(selected);
            setNote("Автоматическая синхронизация выключена. Локальная очередь и серверный конверт сохранены.");
          })} />
        </Row>
        {automatic ? <>
          <Field label="Новая парольная фраза" value={newPassphrase} onChangeText={setNewPassphrase} secureTextEntry hint="Меняется защита ключа восстановления; текущие устройства продолжают синхронизироваться." />
          <Btn small kind="ghost" title="Сменить парольную фразу" busy={busy === "passphrase"} disabled={!newPassphrase} onPress={() => run("passphrase", async () => {
            if (!selected) return;
            await changePassphrase(selected, newPassphrase);
            setNewPassphrase("");
            setNote("Парольная фраза изменена, серверный конверт обновлён.");
          })} />
        </> : null}
        {conflicts.map((conflict) => <Card key={conflict.moduleId} accent={p.warn}>
          <Txt kind="label">конфликт · {conflict.moduleId}</Txt>
          <Txt>На двух устройствах изменён один модуль. Автоматическая перезапись остановлена.</Txt>
          <Txt kind="small">На этом устройстве: {moduleVersion(conflict.local)}</Txt>
          <Txt kind="small">На другом устройстве: {moduleVersion(conflict.remote)}</Txt>
          <Row style={{ flexWrap: "wrap" }}>
            <Btn small title="Оставить локальную" busy={busy === `local:${conflict.moduleId}`} onPress={() => run(`local:${conflict.moduleId}`, async () => {
              if (!selected) return;
              await resolve(selected, conflict.moduleId, "local");
              setNote("Выбрана локальная версия; решение отправлено на сервер.");
            })} />
            <Btn small kind="ghost" title="Взять с другого устройства" busy={busy === `remote:${conflict.moduleId}`} onPress={() => run(`remote:${conflict.moduleId}`, async () => {
              if (!selected) return;
              await resolve(selected, conflict.moduleId, "remote");
              setNote("Версия другого устройства применена.");
            })} />
          </Row>
        </Card>)}
      </> : <Txt kind="dim">Для синхронизации подключите пространство. Файловый экспорт работает и без сервера.</Txt>}
    </Card>
    <Card>
      <Txt kind="h2">Ручной серверный конверт · совместимость</Txt>
      <Txt kind="small">Старый формат fugu-e2ee/1 сохранён для ручного переноса. При включённой автоматической синхронизации ручная отправка отключена, чтобы не заменить версионированный снимок.</Txt>
      {selected ? <Row style={{ flexWrap: "wrap" }}>
        <Btn small title="Зашифровать и отправить" busy={busy === "upload"} disabled={automatic} onPress={() => run("upload", async () => {
          if (!selected) return;
          const client = await api(selected.id);
          const current = await client.sync();
          const result = await client.putSync(await encrypted(), current.data ? current.updated_at : null, current.data ? current.revision ?? null : 0);
          setNote(`Синхронизация отправлена: ${new Date(result.updated_at * 1000).toLocaleString()}.`);
        })} />
        <Btn small kind="ghost" title="Скачать и расшифровать" busy={busy === "download"} disabled={automatic} onPress={() => run("download", async () => {
          if (!selected) return;
          const current = await (await api(selected.id)).sync();
          if (!current.data) throw new Error("На сервере пока нет синхронизации");
          await merge(await decryptBackup(current.data, passphrase));
        })} />
      </Row> : null}
    </Card>
  </>;
}
