export type WeddingLocale = "fr" | "en" | "ar";

export const weddingCopy = {
  fr: {
    methods: "Comment souhaitez-vous vous connecter ?",
    byEmail: "Code par e-mail",
    byPhone: "Code par téléphone",
    byPassword: "Mot de passe",
    phone: "Votre numéro de téléphone",
    phoneDescription:
      "Saisissez le numéro WhatsApp indiqué dans votre invitation, avec l’indicatif du pays (par exemple +33 6 12 34 56 78).",
    passwordDescription:
      "Saisissez votre adresse e-mail et le mot de passe créé dans votre espace invités.",
    phoneSent:
      "Si ce numéro figure dans votre invitation, un code vient d’y être envoyé sur WhatsApp.",
    phonePending:
      "Le code par téléphone n’est pas encore disponible. Choisissez le code par e-mail ou le mot de passe.",
    phoneInvalid:
      "Ce numéro n’est pas valide. Écrivez-le avec l’indicatif du pays, par exemple +33 6 12 34 56 78.",
    phoneCode: "Code reçu sur WhatsApp",
    changePhone: "Changer de numéro",
    password: "Mot de passe",
    wrongPassword: "Adresse ou mot de passe incorrect.",
    signIn: "Espace invités",
    title: "Votre invitation",
    description: "Saisissez l’adresse e-mail à laquelle vous avez reçu votre invitation.",
    email: "Votre adresse e-mail",
    send: "Recevoir mon code",
    pending:
      "Les accès ne sont pas encore ouverts. L’envoi des codes sera disponible après la configuration de l’adresse d’expédition.",
    unknown:
      "Cette adresse n’est pas reconnue. Utilisez l’adresse à laquelle vous avez reçu votre invitation.",
    unavailable:
      "L’envoi du code ne fonctionne pas pour le moment. Réessayez dans quelques minutes.",
    tooMany: "Trop de demandes pour le moment. Réessayez dans une heure.",
    close: "Fermer",
    code: "Code reçu par e-mail",
    open: "Ouvrir mon invitation",
    invalid: "Ce code est incorrect ou expiré.",
    resend: "Recevoir un nouveau code",
    changeEmail: "Changer d’adresse",
    sent: "Un code vient de vous être envoyé par e-mail.",
  },
  en: {
    methods: "How would you like to sign in?",
    byEmail: "Code by email",
    byPhone: "Code by phone",
    byPassword: "Password",
    phone: "Your phone number",
    phoneDescription:
      "Enter the WhatsApp number given in your invitation, with its country code (for example +33 6 12 34 56 78).",
    passwordDescription:
      "Enter your email address and the password you created in your guest space.",
    phoneSent: "If this number is in your invitation, a code has just been sent to it on WhatsApp.",
    phonePending: "Codes by phone are not available yet. Choose the code by email or the password.",
    phoneInvalid:
      "This number is not valid. Write it with its country code, for example +33 6 12 34 56 78.",
    phoneCode: "WhatsApp code",
    changePhone: "Change number",
    password: "Password",
    wrongPassword: "Incorrect email or password.",
    signIn: "Guest Space",
    title: "Your invitation",
    description: "Enter the email address where you received your invitation.",
    email: "Your email address",
    send: "Send me a code",
    pending:
      "Guest access is not open yet. Codes will be available once the sender address is configured.",
    unknown:
      "This email address is not recognised. Use the address where you received your invitation.",
    unavailable: "Codes cannot be sent right now. Please try again in a few minutes.",
    tooMany: "Too many requests for now. Please try again in an hour.",
    close: "Close",
    code: "Email code",
    open: "Open my invitation",
    invalid: "Invalid or expired code.",
    resend: "Send a new code",
    changeEmail: "Change email address",
    sent: "A code has just been sent to your email.",
  },
  ar: {
    methods: "كيف بدّك تفوت؟",
    byEmail: "رمز عالإيميل",
    byPhone: "رمز عالتلفون",
    byPassword: "كلمة السرّ",
    phone: "رقم تلفونك",
    phoneDescription: "اكتب رقم الواتساب المسجّل بدعوتك، مع رمز البلد (مثلاً ‎+33 6 12 34 56 78).",
    passwordDescription: "اكتب إيميلك وكلمة السرّ يلي عملتها بمساحة المعازيم.",
    phoneSent: "إذا هالرقم مسجّل بدعوتك، بعتنالك رمز عالواتساب.",
    phonePending: "الرمز عالتلفون بعده مش متاح. اختار الرمز عالإيميل أو كلمة السرّ.",
    phoneInvalid: "هالرقم مش صحيح. اكتبه مع رمز البلد، مثلاً ‎+33 6 12 34 56 78.",
    phoneCode: "الرمز اللي وصلك عالواتساب",
    changePhone: "غيّر الرقم",
    password: "كلمة السرّ",
    wrongPassword: "الإيميل أو كلمة السرّ غلط.",
    signIn: "مساحة المعازيم",
    title: "دعوتك",
    description: "اكتب الإيميل اللي وصلتك عليه الدعوة.",
    email: "إيميلك",
    send: "ابعتولي الرمز",
    pending: "الدخول بعده مش مفتوح. الرموز بتصير متاحة بعد تجهيز إيميل الإرسال.",
    unknown: "هيدا الإيميل مش معروف. استعمل الإيميل يلي وصلتك عليه الدعوة.",
    unavailable: "ما عم نقدر نبعت الرمز هلّق. جرّبوا بعد كم دقيقة.",
    tooMany: "في كتير طلبات هلّق. جرّبوا بعد ساعة.",
    close: "سكّر",
    code: "الرمز اللي وصلك بالإيميل",
    open: "افتح دعوتي",
    invalid: "هيدا الرمز غلط أو خلصت مدّته.",
    resend: "ابعتولي رمز جديد",
    changeEmail: "غيّر الإيميل",
    sent: "بعتنالك رمز عالإيميل.",
  },
} satisfies Record<WeddingLocale, Record<string, string>>;

export function localeDirection(locale: WeddingLocale) {
  return locale === "ar" ? "rtl" : "ltr";
}
