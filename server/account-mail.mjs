import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const lifetime = 10 * 60_000;
const messages = {
  en: {
    admin: ["Administrator sign-in", "Your code for the administrator dashboard"],
    verify: ["Confirm your email", "Your email confirmation code"],
    reset: ["Reset your password", "Your password reset code"],
    note: "This code expires in 10 minutes. Never share it. If you didn't request it, ignore this email.",
  },
  ru: {
    admin: ["Вход в кабинет администратора", "Ваш код для входа в кабинет администратора"],
    verify: ["Подтвердите почту", "Ваш код подтверждения почты"],
    reset: ["Сброс пароля", "Ваш код для смены пароля"],
    note: "Код действует 10 минут. Никому его не сообщайте. Если вы не запрашивали код, проигнорируйте это письмо.",
  },
  uk: {
    admin: ["Вхід до кабінету адміністратора", "Ваш код для входу до кабінету адміністратора"],
    verify: ["Підтвердьте пошту", "Ваш код підтвердження пошти"],
    reset: ["Скидання пароля", "Ваш код для зміни пароля"],
    note: "Код діє 10 хвилин. Нікому його не повідомляйте. Якщо ви не запитували код, проігноруйте цей лист.",
  },
  es: {
    admin: ["Acceso al panel de administración", "Tu código de acceso al panel de administración"],
    verify: ["Confirma tu correo", "Tu código de confirmación"],
    reset: ["Restablece tu contraseña", "Tu código para cambiar la contraseña"],
    note: "El código caduca en 10 minutos. No lo compartas con nadie. Si no lo solicitaste, ignora este mensaje.",
  },
};

// Only the outbound request carries the code and the address. No credentials in URLs or logs.
export function resendDelivery(apiKey) {
  if (!apiKey?.trim()) return null;
  return async ({ to, lang, code, purpose }) => {
    const text = messages[lang];
    const [subject, title] = text[purpose];
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer " + apiKey.trim(), "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Nail Coach AI <no-reply@mail.nailcoachai.com>", to: [to],
        subject: subject + " · Nail Coach AI",
        text: title + "\n\n" + code + "\n\n" + text.note + "\n\nNail Coach AI",
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok || !(await response.json()).id) throw new Error("Mail delivery unavailable");
  };
}

function proof(secret, id, purpose, nonce, code) {
  return createHmac("sha256", secret).update(["account-code-v1", id, purpose, nonce, code].join(".")).digest();
}

// Consume the per-profile quota and persist the challenge with the same conditional write.
// Return a delivery function so no email is sent if the write fails.
export function prepareCode(student, id, purpose, to, lang, secret, send) {
  const now = Date.now();
  const recent = (student.mailTimes ?? []).filter(time => time > now - 60 * 60_000);
  if (recent.length >= 5 || recent.at(-1) > now - 60_000) return null;
  const code = String(randomInt(100_000_000)).padStart(8, "0");
  const nonce = randomBytes(16).toString("base64url");
  student.mailTimes = [...recent, now];
  student.challenge = {
    purpose, nonce, expires: now + lifetime, remaining: 5,
    hash: proof(secret, id, purpose, nonce, code).toString("base64url"),
  };
  return async () => {
    try {
      const locale = typeof lang === "string" && Object.hasOwn(messages, lang) ? lang : "en";
      await send({ to, lang: locale, code, purpose });
      return true;
    } catch {
      // Providers may include addresses and authorization details in errors.
      return false;
    }
  };
}

// Persist a failed attempt before responding. On success the caller commits the
// consumed challenge and the profile change together under the same ETag.
export async function consumeCode(entry, id, purpose, code, secret, store, path, bucket = entry?.value) {
  const challenge = bucket?.challenge;
  if (!challenge || challenge.purpose !== purpose || challenge.expires <= Date.now() ||
      challenge.remaining < 1 || typeof code !== "string" || !/^\d{8}$/.test(code)) return false;
  const actual = proof(secret, id, purpose, challenge.nonce, code);
  if (!timingSafeEqual(actual, Buffer.from(challenge.hash, "base64url"))) {
    if (--challenge.remaining <= 0) delete bucket.challenge;
    await store.write(path, entry.value, entry.etag);
    return false;
  }
  delete bucket.challenge;
  return true;
}
