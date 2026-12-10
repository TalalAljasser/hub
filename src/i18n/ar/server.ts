import type { Catalogue } from '..'

/*
 * Arabic for the Hub server's side of the app: AI requests and their messages, the AI
 * settings and morning brief, connections that are coming soon, and deleting the account.
 * Merged into AR in ./index.ts.
 */
export const SERVER_AR: Catalogue = {
  // AI: what the server's answers mean (lib/ai.ts)
  'AI runs on your own Claude account. Add your Claude API key to use it.': 'يعمل الذكاء الاصطناعي على حسابك أنت لدى Claude. أضف مفتاح Claude API الخاص بك لتستخدمه.',
  'That doesn’t look like a Claude API key. It starts with sk-ant-.': 'لا يبدو هذا مفتاح Claude API. يبدأ المفتاح بـ sk-ant-.',
  'Anthropic didn’t accept that key. Check it’s copied in full and hasn’t been turned off.': 'لم تقبل Anthropic هذا المفتاح. تأكّد من أنك نسخته كاملًا وأنه لم يُعطَّل.',
  'Your Anthropic account is out of credit. Add some in the Claude Console, then try again.': 'نفد رصيد حسابك لدى Anthropic. أضف رصيدًا من Claude Console ثم حاول مرة أخرى.',
  'AI is paused for now. Try again later.': 'الذكاء الاصطناعي متوقف مؤقتًا. حاول مرة أخرى لاحقًا.',
  'That’s a lot of AI requests at once. Wait a minute and try again.': 'طلبات كثيرة للذكاء الاصطناعي في وقت واحد. انتظر دقيقة ثم حاول مرة أخرى.',
  'Claude is busy. Try again in a minute.': 'Claude مشغول. حاول مرة أخرى بعد دقيقة.',
  'That’s too much for AI in one go. Try something shorter.': 'هذا أكثر مما يستطيع الذكاء الاصطناعي معالجته دفعة واحدة. جرّب شيئًا أقصر.',
  'Update Hub to keep using this.': 'حدّث Hub لمواصلة استخدام هذه الميزة.',
  'Claude wouldn’t do that one.': 'لم يقبل Claude تنفيذ هذا الطلب.',
  'That came out too long. Try asking for less.': 'جاءت الإجابة أطول من اللازم. جرّب أن تطلب أقل.',
  'Claude’s answer came back garbled. Try again.': 'وصلت إجابة Claude مشوّهة. حاول مرة أخرى.',
  'AI isn’t available on the Hub server right now.': 'الذكاء الاصطناعي غير متاح على خادم Hub حاليًا.',
  'Claude is having trouble right now. Try again in a moment.': 'يواجه Claude مشكلة الآن. حاول مرة أخرى بعد قليل.',
  'Couldn’t read that picture.': 'تعذّرت قراءة هذه الصورة.',

  // AI: whether it can be asked (features/ai/status.ts)
  'You’re offline. This needs the internet.': 'أنت غير متصل بالإنترنت. هذا يتطلب اتصالًا بالإنترنت.',
  'AI features need the Hub server, which isn’t set up in this version.': 'تحتاج ميزات الذكاء الاصطناعي إلى خادم Hub، وهو غير مُعدّ في هذا الإصدار.',
  'Couldn’t reach the Hub server. Try again in a moment.': 'تعذّر الوصول إلى خادم Hub. حاول مرة أخرى بعد قليل.',
  'Something went wrong. Try again.': 'حدث خطأ ما. حاول مرة أخرى.',

  // AI settings (features/ai/settings.tsx)
  'AI (Claude)': 'الذكاء الاصطناعي (Claude)',
  'Checking…': 'جارٍ التحقق…',
  'Claude is ready. Ask Hub, Brain dump, Snap, Plan my day and the weekly review all work.': 'Claude جاهز. تعمل «اسأل Hub» و«تفريغ الأفكار» و«التقاط» و«خطّط ليومي» والمراجعة الأسبوعية.',
  'AI and your Claude API key': 'الذكاء الاصطناعي ومفتاح Claude API الخاص بك',
  'Claude API key': 'مفتاح Claude API',
  'Your Claude API key': 'مفتاح Claude API الخاص بك',
  'Make one in the Claude Console under API keys, then paste it here. You pay Anthropic for what you use; {app} adds nothing.':
    'أنشئ مفتاحًا في Claude Console من قسم API keys، ثم الصقه هنا. تدفع لـ Anthropic مقابل ما تستخدمه فقط، ولا يضيف {app} أي رسوم.',
  'Get a key': 'احصل على مفتاح',
  'Your AI runs on the {app} server’s own Claude key.': 'يعمل الذكاء الاصطناعي لديك بمفتاح Claude الخاص بخادم {app}.',
  Replace: 'استبدال',
  'It’s kept encrypted on the {app} server and only used for your own AI requests. Removing it turns AI off on all your devices.':
    'يُحفظ مشفّرًا على خادم {app} ولا يُستخدم إلا لطلبات الذكاء الاصطناعي الخاصة بك. وإزالته توقف الذكاء الاصطناعي على كل أجهزتك.',
  'Morning brief': 'الموجز الصباحي',
  'A few lines about your day on the hub each morning, written once a day.': 'بضعة أسطر عن يومك في الصفحة الرئيسية كل صباح، تُكتب مرة واحدة في اليوم.',
  'Send it as a notification': 'أرسله كإشعار',
  'Written and sent at this time each morning to your devices with reminders on.': 'يُكتب ويُرسل في هذا الوقت كل صباح إلى أجهزتك التي فُعّلت فيها التذكيرات.',
  'Brief time': 'وقت الموجز',
  'Sort my inbox': 'رتّب بريدي الوارد',
  'Sorts new emails into Needs reply, FYI and Newsletters from the sender, subject and preview, and sums up a long email (or finds its deadline) when you open it, which sends its text.':
    'يرتّب الرسائل الجديدة في «تحتاج إلى رد» و«للعلم» و«النشرات» بحسب المرسل والموضوع والمعاينة، ويلخّص الرسالة الطويلة (أو يجد موعدها النهائي) عند فتحها، وهذا يرسل نصها.',
  'Only what each feature needs is sent to Claude, through the Hub server, on your own key. Shop names from imported payments are sent too, so they’re filed under a category. Nothing else is added or changed until you say so.':
    'لا يُرسل إلى Claude إلا ما تحتاجه كل ميزة، عبر خادم Hub وبمفتاحك أنت. وتُرسل أيضًا أسماء المتاجر من المدفوعات المستوردة لتصنيفها. ولا يُضاف أو يُغيَّر شيء آخر حتى توافق.',

  // The morning brief on the hub (features/ai/MorningBrief.tsx)
  'That task is already done or gone.': 'هذه المهمة منجزة أو محذوفة بالفعل.',
  'Writing your morning brief…': 'جارٍ كتابة موجزك الصباحي…',
  'Your morning': 'صباحك',
  'Write it again': 'اكتبه مرة أخرى',
  'Hide until tomorrow': 'إخفاء حتى الغد',

  // Connections not open to everyone yet
  'Coming soon.': 'قريبًا.',
  'Google Calendar is coming soon.': 'تقويم Google قادم قريبًا.',
  'Whoop is coming soon': 'Whoop قادم قريبًا',
  'Connecting Whoop isn’t open to everyone yet. Everything else in Health works as normal.': 'ربط Whoop غير متاح للجميع بعد. كل ما عدا ذلك في قسم الصحة يعمل كالمعتاد.',
  'Bank link is coming soon': 'ربط البنك قادم قريبًا',
  'Linking a bank isn’t open to everyone yet. You can still import statements and log spending by hand.': 'ربط البنك غير متاح للجميع بعد. لا يزال بإمكانك استيراد كشوف الحساب وتسجيل الإنفاق يدويًا.',

  // Deleting the account (features/account/)
  'Delete account': 'حذف الحساب',
  'Delete account…': 'حذف الحساب…',
  'Deletes your Hub account ({email}) and everything in it: your data on every device, reminders, and your email, calendar, Whoop and bank connections.':
    'يحذف حسابك في Hub ‏({email}) وكل ما فيه: بياناتك على كل الأجهزة، والتذكيرات، وربط البريد الإلكتروني والتقويم وWhoop والبنك.',
  'This can’t be undone.': 'لا يمكن التراجع عن ذلك.',
  'If you want a copy, use Export backup under Privacy & data first. Email, Whoop and your bank keep their own copies; only Hub’s access to them ends.':
    'إن أردت نسخة، فاستخدم «تصدير نسخة احتياطية» في «الخصوصية والبيانات» أولًا. يحتفظ البريد الإلكتروني وWhoop والبنك بنسخها الخاصة، وينتهي فقط وصول Hub إليها.',
  'Last check: delete your Hub account and everything in it, on every device? This can’t be undone.': 'تأكيد أخير: هل تريد حذف حسابك في Hub وكل ما فيه على جميع أجهزتك؟ لا يمكن التراجع عن ذلك.',
  'Deleting…': 'جارٍ الحذف…',
  'Delete everything': 'حذف كل شيء',
  Cancel: 'إلغاء',
  'You’re offline. Deleting your account needs the internet.': 'أنت غير متصل بالإنترنت. يتطلب حذف حسابك اتصالًا بالإنترنت.',
  'Sign in to sync first, then try again.': 'سجّل الدخول إلى المزامنة أولًا، ثم حاول مرة أخرى.',
  'Couldn’t confirm your sign-in. Check your connection and try again.': 'تعذّر تأكيد تسجيل دخولك. تحقق من اتصالك وحاول مرة أخرى.',
  'Couldn’t reach the Hub server. Check your connection and try again.': 'تعذّر الوصول إلى خادم Hub. تحقق من اتصالك وحاول مرة أخرى.',
  'The Hub server couldn’t delete your account just now. Nothing was deleted on this device. Try again later.':
    'تعذّر على خادم Hub حذف حسابك الآن. لم يُحذف شيء على هذا الجهاز. حاول مرة أخرى لاحقًا.',
  'Couldn’t reach the sync service. Check your connection and try again.': 'تعذّر الوصول إلى خدمة المزامنة. تحقق من اتصالك وحاول مرة أخرى.',
  'Your sync account couldn’t be deleted just now. Try again later.': 'تعذّر حذف حساب المزامنة الآن. حاول مرة أخرى لاحقًا.',
}
