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
        body: "Nous serions très heureux de vous retrouver pour célébrer notre mariage.\n\nVous trouverez dans votre invitation le programme de la journée et pourrez nous indiquer si vous serez des nôtres.",
      },
      en: {
        subject: "You are invited to our wedding",
        body: "We would be delighted to have you with us to celebrate our wedding.\n\nYour invitation holds the programme of the day, and lets you tell us whether you will join us.",
      },
      ar: {
        subject: "معزومين عَ عرسنا",
        body: "منتشرّف بوجودكن معنا لنحتفل بعرسنا.\n\nبدعوتكن بتلاقوا برنامج النهار، وفيكن تخبّرونا إذا رح تكونوا معنا.",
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
    },
  },
  inform: { page: "itinerary", reply: "any", texts: {} },
  thank: {
    page: "card",
    reply: "coming",
    texts: {
      fr: {
        subject: "Merci !",
        body: "Bonjour,\n\nMerci du fond du cœur d’avoir partagé cette journée avec nous. Votre présence a compté plus que tout.",
      },
      en: {
        subject: "Thank you!",
        body: "Hello,\n\nThank you from the bottom of our hearts for sharing this day with us. Your presence meant the world to us.",
      },
      ar: {
        subject: "شكراً!",
        body: "مرحبا،\n\nشكراً من كل قلبنا إنكن شاركتونا هالنهار. وجودكن كان أغلى شي.\n\nمنشوفكن عن قريب!",
      },
    },
  },
};
