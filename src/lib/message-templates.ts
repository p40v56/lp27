// Where a message starts from. Picking a goal fills in who it is for, the page
// its button opens and a first text in every language; the administrators
// change whatever they like afterwards. Wording only: no name, date or place.
import type { LinkPage } from "./mail";
import type { MessageTexts, ReplyFilter } from "./message-spec";

export const messageGoals = ["invite", "remind", "inform", "thank"] as const;
export type MessageGoal = (typeof messageGoals)[number];

export const goalNames: Record<MessageGoal, { title: string; note: string }> = {
  invite: {
    title: "Inviter",
    note: "Le premier message : il ouvre le faire-part de chacun.",
  },
  remind: {
    title: "Relancer les réponses",
    note: "Seulement à ceux dont la réponse manque ; le site précise à chacun ce qui manque.",
  },
  inform: {
    title: "Informer",
    note: "Une nouvelle ou un rappel pratique : programme, dress code, trajet, plan de table…",
  },
  thank: {
    title: "Remercier",
    note: "Après le jour J, à ceux qui sont venus.",
  },
};

export const goalStarts: Record<
  MessageGoal,
  { page: LinkPage; reply: ReplyFilter; texts: MessageTexts }
> = {
  invite: {
    page: "card",
    reply: "any",
    texts: {
      fr: {
        subject: "Vous êtes invités à notre mariage",
        body: "Bonjour,\n\nNous serions très heureux de vous compter parmi nous pour notre mariage.\n\nLe bouton ci-dessous ouvre votre invitation : vous y trouverez le programme et pourrez nous répondre en quelques instants.\n\nÀ très bientôt !",
      },
      en: {
        subject: "You are invited to our wedding",
        body: "Hello,\n\nWe would be delighted to have you with us for our wedding.\n\nThe button below opens your invitation: you will find the programme there and can reply in a few moments.\n\nSee you very soon!",
      },
      ar: {
        subject: "معزومين عَ عرسنا",
        body: "مرحبا،\n\nمنتشرّف بوجودكن معنا بعرسنا.\n\nالزرّ تحت بيفتح دعوتكن: بتلاقوا فيها البرنامج وفيكن تجاوبونا بكم ثانية.\n\nناطرينكن!",
      },
      "ar-Latn": {
        subject: "Ma3zoumin 3a 3ersna",
        body: "Mar7aba,\n\nMnetsharraf bi woujoudkon ma3na bi 3ersna.\n\nEl zerr ta7t byefta7 da3wetkon: btle2o fiya el bernamej w fikon tjewbouna bi kam senye.\n\nNatrinkon!",
      },
    },
  },
  remind: {
    page: "replies",
    reply: "missing",
    texts: {
      fr: {
        subject: "Votre réponse à notre invitation",
        body: "Bonjour,\n\nNous n’avons pas encore toutes les réponses à notre invitation. Le bouton ci-dessous ouvre directement la page pour répondre, en quelques instants.\n\nMerci !",
      },
      en: {
        subject: "Your reply to our invitation",
        body: "Hello,\n\nWe do not have every reply to our invitation yet. The button below opens the reply page directly; it only takes a moment.\n\nThank you!",
      },
      ar: {
        subject: "جوابكن عَ دعوتنا",
        body: "مرحبا،\n\nبعد ما وصلتنا كل الأجوبة عَ دعوتنا. الزرّ تحت بيفتح دغري صفحة الجواب، وما بتاخد إلا كم ثانية.\n\nشكراً!",
      },
      "ar-Latn": {
        subject: "Jawabkon 3a da3wetna",
        body: "Mar7aba,\n\nBa3d ma wosletna kell el ajwibe 3a da3wetna. El zerr ta7t byefta7 deghre saf7et el jaweb, w ma btekhod ella kam senye.\n\nShukran!",
      },
    },
  },
  inform: { page: "itinerary", reply: "any", texts: {} },
  thank: {
    page: "card",
    reply: "coming",
    texts: {
      fr: {
        subject: "Merci !",
        body: "Bonjour,\n\nMerci du fond du cœur d’avoir partagé cette journée avec nous. Votre présence a compté plus que tout.\n\nÀ très bientôt !",
      },
      en: {
        subject: "Thank you!",
        body: "Hello,\n\nThank you from the bottom of our hearts for sharing this day with us. Your presence meant the world to us.\n\nSee you very soon!",
      },
      ar: {
        subject: "شكراً!",
        body: "مرحبا،\n\nشكراً من كل قلبنا إنكن شاركتونا هالنهار. وجودكن كان أغلى شي.\n\nمنشوفكن عن قريب!",
      },
      "ar-Latn": {
        subject: "Shukran!",
        body: "Mar7aba,\n\nShukran men kell albna enno sherektouna hal nhar. Woujoudkon ken aghla shi.\n\nMenshoufkon 3an arib!",
      },
    },
  },
};
