import type { Catalogue } from '..'

/*
 * Arabic for Claude's features (Ask, Brain dump, Snap, Plan my day, the weekly review),
 * the coach and Whoop, email and calendar settings, the bank link and the connected bits.
 * See docs/I18N.md. The English is the key.
 */
export const AI_AR: Catalogue = {
  // What Claude adds, and the week in numbers
  'Added {what}.': 'تمت إضافة {what}.',
  'Tasks done': 'المهام المنجزة',
  'Habit days': 'أيام العادات',
  'To {name}: {notes}': 'إلى {name}: {notes}',
  nothing: 'لا شيء',
  '{n} email drafts': {
    zero: 'لا مسودات بريد',
    one: 'مسودة بريد واحدة',
    two: 'مسودتا بريد',
    few: '{n} مسودات بريد',
    many: '{n} مسودة بريد',
    other: '{n} مسودة بريد',
  },
  Adhkar: 'الأذكار',

  // Ask
  'What’s on this week?': 'ما الذي لديّ هذا الأسبوع؟',
  'What should I focus on today?': 'على ماذا أركّز اليوم؟',
  'How’s my spending this month compared with last?': 'كيف إنفاقي هذا الشهر مقارنةً بالشهر الماضي؟',
  'When’s my next exam, and what’s due before it?': 'متى اختباري القادم، وما المطلوب تسليمه قبله؟',
  'What’s overdue?': 'ما المتأخر عن موعده؟',
  'Which habits am I keeping up?': 'ما العادات التي أواظب عليها؟',
  'Whose birthday is coming up?': 'من يقترب عيد ميلاده؟',
  'Sorry, I couldn’t work that out. Try asking another way.': 'عذرًا، لم أتمكن من معرفة ذلك. جرّب أن تسأل بطريقة أخرى.',
  'New chat': 'محادثة جديدة',
  'Ask a follow-up…': 'اطرح سؤال متابعة…',
  'Ask about your plans, money, habits…': 'اسأل عن خططك وأموالك وعاداتك…',
  'Your question': 'سؤالك',
  'Ask anything about your own {app}': 'اسأل عن أي شيء في {app} الخاص بك',
  'Answers come from what’s saved in {app}: your calendar, tasks, money, habits, journal and more.':
    'تأتي الإجابات مما هو محفوظ في {app}: تقويمك ومهامك وأموالك وعاداتك ويومياتك وغيرها.',
  'Open {name}': 'فتح {name}',

  // Brain dump
  'Claude didn’t find anything to add. Try saying a bit more.': 'لم يجد Claude شيئًا لإضافته. جرّب أن تقول المزيد.',
  'Couldn’t add them. Try again.': 'تعذّرت إضافتها. حاول مرة أخرى.',
  'Sort it out': 'رتّبها',
  'Sorting it out…': 'جارٍ الترتيب…',
  'Here’s what Claude found. Untick anything you don’t want and fix anything that’s off, then add them.':
    'هذا ما وجده Claude. ألغِ تحديد ما لا تريده وصحّح ما ليس دقيقًا، ثم أضفها.',
  'Get everything off your mind: things to do, plans, ideas, emails to send. Ramble as much as you like; Claude sorts it into tasks, events, ideas and drafts for you to check.':
    'أفرغ كل ما يشغل بالك: أشياء عليك فعلها، وخطط، وأفكار، ورسائل بريد عليك إرسالها. استرسل كما تشاء؛ وسيرتّبها Claude في مهام وأحداث وأفكار ومسودات لتراجعها.',
  'e.g. “need to finish the essay by friday 5pm, dentist next tuesday at 3, buy milk, idea for a podcast about cooking, email sam about the trip dates”':
    'مثلًا: «عليّ إنهاء المقال قبل الجمعة 5 مساءً، طبيب الأسنان الثلاثاء القادم الساعة 3، شراء حليب، فكرة بودكاست عن الطبخ، مراسلة سامي بشأن مواعيد الرحلة»',

  // Plan my day
  'Claude couldn’t fit anything into today. Try again, or free up some time.': 'لم يتمكن Claude من إدراج أي شيء في يومك. حاول مرة أخرى، أو فرّغ بعض الوقت.',
  'Planned {n} tasks into today.': {
    zero: 'لم تُدرج أي مهمة في خطة اليوم.',
    one: 'أُدرجت مهمة واحدة في خطة اليوم.',
    two: 'أُدرجت مهمتان في خطة اليوم.',
    few: 'أُدرجت {n} مهام في خطة اليوم.',
    many: 'أُدرجت {n} مهمة في خطة اليوم.',
    other: 'أُدرجت {n} مهمة في خطة اليوم.',
  },
  '{n} kept their own dates.': {
    zero: 'لم تحتفظ أي مهمة بتاريخها.',
    one: 'بقيت مهمة واحدة على تاريخها.',
    two: 'بقيت مهمتان على تاريخهما.',
    few: 'بقيت {n} مهام على تواريخها.',
    many: 'بقيت {n} مهمة على تواريخها.',
    other: 'بقيت {n} مهمة على تواريخها.',
  },
  'Couldn’t save the plan. Try again.': 'تعذّر حفظ الخطة. حاول مرة أخرى.',
  'Use this plan': 'اعتماد هذه الخطة',
  'Fitting your tasks around your day…': 'جارٍ توزيع مهامك على يومك…',
  'The day’s nearly over': 'أوشك اليوم على الانتهاء',
  'There’s no time left to plan today. Try in the morning.': 'لم يبقَ وقت للتخطيط اليوم. جرّب في الصباح.',
  'Nothing to plan': 'لا شيء للتخطيط',
  'No tasks are due today without a time. Add some (or give tasks today’s date) and try again.':
    'لا توجد مهام مستحقة اليوم بلا وقت محدد. أضف بعضها (أو اجعل تاريخ بعض المهام اليوم) وحاول مرة أخرى.',
  'No free time left today': 'لم يبقَ وقت فراغ اليوم',
  'Your events, classes and prayers fill the rest of the day.': 'أحداثك ومحاضراتك وصلواتك تملأ بقية اليوم.',
  prayer: 'صلاة',
  'in your calendar': 'في تقويمك',
  'Leave out {name}': 'استبعاد {name}',
  'Not planned today: {tasks}': 'لم تُدرج في خطة اليوم: {tasks}',
  'Using the plan sets these times on the tasks, so they remind you then. You can undo it straight after.':
    'اعتماد الخطة يضبط هذه الأوقات على المهام، فتذكّرك بها في حينها. ويمكنك التراجع عن ذلك بعده مباشرة.',

  // Snap
  'Couldn’t open that picture. Try another one.': 'تعذّر فتح هذه الصورة. جرّب صورة أخرى.',
  'Nothing to add was found in that picture.': 'لم يُعثر في هذه الصورة على شيء لإضافته.',
  'Couldn’t save it. Try again.': 'تعذّر الحفظ. حاول مرة أخرى.',
  'Snap to add': 'التقاط للإضافة',
  'Scan a receipt': 'مسح إيصال',
  'New photo': 'صورة جديدة',
  'Add to Money': 'إضافة إلى المال',
  'Take a photo of a poster, letter, timetable or screenshot. Claude finds the dates, and you choose what goes in your calendar and tasks.':
    'التقط صورة لملصق أو رسالة أو جدول أو لقطة شاشة. يجد Claude التواريخ، وتختار أنت ما يُضاف إلى تقويمك ومهامك.',
  'Take a photo of a receipt. Claude reads the total, the shop and the date, and you check it before it goes into Money.':
    'التقط صورة لإيصال. يقرأ Claude الإجمالي والمتجر والتاريخ، وتراجعه أنت قبل إضافته إلى المال.',
  'Take a photo': 'التقاط صورة',
  'Choose a picture': 'اختيار صورة',
  'Your photo': 'صورتك',
  'Reading the dates…': 'جارٍ قراءة التواريخ…',
  'Reading the receipt…': 'جارٍ قراءة الإيصال…',
  'Check these, untick anything you don’t want, then add them.': 'راجع هذه، وألغِ تحديد ما لا تريده، ثم أضفها.',
  'That doesn’t look like a receipt. Fill it in yourself or try another photo.': 'لا يبدو هذا إيصالًا. املأ البيانات بنفسك أو جرّب صورة أخرى.',
  'Try another picture': 'جرّب صورة أخرى',
  'Shop or place': 'المتجر أو المكان',

  // Weekly review
  'Week before': 'الأسبوع السابق',
  'Week after': 'الأسبوع التالي',
  'Past reviews': 'المراجعات السابقة',
  'Notes only': 'ملاحظات فقط',
  'Claude’s review came back empty. Try again.': 'عادت مراجعة Claude فارغة. حاول مرة أخرى.',
  'Review saved.': 'حُفظت المراجعة.',
  'Couldn’t save the review.': 'تعذّر حفظ المراجعة.',
  'Looking back at your week…': 'جارٍ استعراض أسبوعك…',
  'Claude looks back at your week (tasks, habits, sleep, spending, study and mood) and suggests three things to focus on next.':
    'يستعرض Claude أسبوعك (المهام والعادات والنوم والإنفاق والدراسة والمزاج) ويقترح ثلاثة أمور تركّز عليها بعد ذلك.',
  'Not much was logged this week, so it’ll be a short one.': 'لم يُسجَّل الكثير هذا الأسبوع، لذا ستكون مراجعة قصيرة.',
  'Your notes': 'ملاحظاتك',
  'What went well, what didn’t, anything to remember…': 'ما الذي سار جيدًا، وما الذي لم يسر، وأي شيء تريد تذكّره…',
  'Delete this review': 'حذف هذه المراجعة',
  'Review deleted.': 'حُذفت المراجعة.',
  'Write again': 'الكتابة من جديد',
  'Write my review': 'اكتب مراجعتي',
  'Save review': 'حفظ المراجعة',
  Wins: 'الإنجازات',
  Patterns: 'الأنماط',
  'Focus next week': 'التركيز الأسبوع القادم',

  // What Claude found, to check before adding
  Events: 'الأحداث',
  'Email drafts': 'مسودات البريد',
  '{group} ({n})': '{group} ({n})',
  'Add this': 'إضافة هذا',
  'Due time': 'وقت الاستحقاق',
  '{priority} priority': 'أولوية {priority}',
  'No priority': 'بلا أولوية',
  'Where (optional)': 'المكان (اختياري)',
  'To (optional)': 'إلى (اختياري)',
  'Subject (optional)': 'الموضوع (اختياري)',
  'Saved to Email drafts, where Write it properly turns it into a finished email.': 'تُحفظ في مسودات البريد، حيث يحوّلها زر «صياغتها بإتقان» إلى رسالة جاهزة.',
  'Add selected': 'إضافة المحدد',
  'Add {n} items': {
    zero: 'إضافة {n} عنصر',
    one: 'إضافة عنصر واحد',
    two: 'إضافة عنصرين',
    few: 'إضافة {n} عناصر',
    many: 'إضافة {n} عنصرًا',
    other: 'إضافة {n} عنصر',
  },

  // Reminder times
  'Reminder times': 'أوقات التذكير',
  'Morning summary': 'ملخص الصباح',
  'Your day: tasks, events, exams, birthdays.': 'يومك: المهام والأحداث والاختبارات وأعياد الميلاد.',
  'Morning summary time': 'وقت ملخص الصباح',
  'Before events': 'قبل الأحداث',
  'How early to remind you.': 'كم يذكّرك قبلها.',
  'Minutes before events': 'الدقائق قبل الأحداث',
  'At the start': 'عند البداية',
  'A week, a day and an hour before.': 'قبلها بأسبوع ويوم وساعة.',
  'Exam reminders': 'تذكيرات الاختبارات',
  'Subscription renewals': 'تجديد الاشتراكات',
  'Before each one renews.': 'قبل تجديد كل منها.',
  'Renewal reminders': 'تذكيرات التجديد',
  'Expiring documents': 'المستندات التي ستنتهي صلاحيتها',
  'ID, passport, licence, insurance…': 'الهوية وجواز السفر والرخصة والتأمين…',
  'Expiry reminders': 'تذكيرات انتهاء الصلاحية',
  Birthdays: 'أعياد الميلاد',
  '{n} days before and on the day.': 'قبلها بـ{n} أيام وفي اليوم نفسه.',
  'Birthday reminders': 'تذكيرات أعياد الميلاد',
  'Bed at {time}, wind-down {minutes} min before.': 'النوم في {time}، والاسترخاء قبله بـ{minutes} د.',
  'Bed at {time}.': 'النوم في {time}.',
  'Smart: fits your sleep need each night, wind-down {minutes} min before.': 'ذكي: يتكيّف مع حاجتك للنوم كل ليلة، والاسترخاء قبله بـ{minutes} د.',
  'Smart: fits your sleep need each night.': 'ذكي: يتكيّف مع حاجتك للنوم كل ليلة.',
  'Set in Health': 'الضبط في الصحة',

  // Siri
  'Couldn’t copy the link. Press and hold to copy it instead.': 'تعذّر نسخ الرابط. اضغط مطولًا لنسخه.',
  'Siri: “{phrase}”': 'Siri: «{phrase}»',
  'Add to {app}': 'أضف إلى {app}',
  'Say “Hey Siri, add to {app}”, speak a task (“call the dentist Friday 5pm”), and it lands in your tasks.':
    'قل «يا Siri، أضف إلى {app}»، ثم انطق مهمة («اتصل بطبيب الأسنان الجمعة 5 مساءً»)، فتُضاف إلى مهامك.',
  'Sign in to sync first.': 'سجّل الدخول للمزامنة أولًا.',
  'Siri is set up from another device. Make a new link here to set it up again (the old one stops working).':
    'تم إعداد Siri من جهاز آخر. أنشئ رابطًا جديدًا هنا لإعداده من جديد (سيتوقف الرابط القديم عن العمل).',
  'Set up Siri': 'إعداد Siri',
  'On iPhone open {shortcuts} → {plus} → add {dictate}.': 'على iPhone، افتح {shortcuts} ← {plus} ← أضف {dictate}.',
  'Dictate Text': 'إملاء النص',
  'Add {getContents}, paste the link. Tap the arrow: {method} {post}, {body} {json}, add a {text} field named {name} set to {dictated}.':
    'أضف {getContents}، والصق الرابط. اضغط السهم: {method} {post}، و{body} {json}، وأضف حقل {text} باسم {name} قيمته {dictated}.',
  'Dictated Text': 'النص المُملى',
  'Name the shortcut {name}. Done: “Hey Siri, add to {app}”.': 'سمِّ الاختصار {name}. انتهيت: «يا Siri، أضف إلى {app}».',

  // Calendar links
  'Calendars from Google, Outlook, iCloud or your workplace show in your calendar. Deadlines from course sites like Moodle become tasks. {app} checks them every {n} minutes.':
    'تظهر التقويمات من Google أو Outlook أو iCloud أو جهة عملك في تقويمك، وتصبح مواعيد التسليم من مواقع المواد مثل Moodle مهامًا. يتحقق {app} منها كل {n} دقيقة.',
  'Sign in to sync first: the {app} server fetches calendar links for you.': 'سجّل الدخول للمزامنة أولًا: خادم {app} هو من يجلب روابط التقويم لك.',
  'Paste a calendar link (https:// or webcal://)': 'الصق رابط تقويم (https:// أو webcal://)',
  'Calendar link': 'رابط التقويم',
  'Where do I find the link?': 'أين أجد الرابط؟',
  '{google} Calendar settings → your calendar → {secret}.': '{google} إعدادات التقويم ← تقويمك ← {secret}.',
  'Secret address in iCal format': 'العنوان السري بتنسيق iCal',
  '{outlook} outlook.com → Settings → Calendar → Shared calendars → {publish} → copy the ICS link.':
    '{outlook} outlook.com ← الإعدادات ← التقويم ← التقويمات المشتركة ← {publish} ← انسخ رابط ICS.',
  'Publish a calendar': 'نشر تقويم',
  '{icloud} Calendar app → right-click (or tap ⓘ by) the calendar → {public} → copy the link.':
    '{icloud} تطبيق التقويم ← انقر بزر الماوس الأيمن على التقويم (أو اضغط ⓘ بجانبه) ← {public} ← انسخ الرابط.',
  'Public Calendar': 'تقويم عام',
  '{sites} look for a calendar export or subscribe link. In Moodle, for example: Calendar → {importExport} → {export} → All courses, Recent and next {n} days → {getUrl}.':
    '{sites} ابحث عن رابط لتصدير التقويم أو الاشتراك فيه. في Moodle مثلًا: التقويم ← {importExport} ← {export} ← جميع المقررات، والأيام الأخيرة والـ{n} يومًا القادمة ← {getUrl}.',
  'Course sites:': 'مواقع المواد:',
  'Import or export calendars': 'استيراد التقويمات أو تصديرها',
  'Export calendar': 'تصدير التقويم',
  'Get calendar URL': 'الحصول على رابط التقويم',
  'Not synced yet': 'لم تتم المزامنة بعد',
  '{n} deadlines · updated {time}': {
    zero: 'لا مواعيد تسليم · آخر تحديث {time}',
    one: 'موعد تسليم واحد · آخر تحديث {time}',
    two: 'موعدا تسليم · آخر تحديث {time}',
    few: '{n} مواعيد تسليم · آخر تحديث {time}',
    many: '{n} موعد تسليم · آخر تحديث {time}',
    other: '{n} موعد تسليم · آخر تحديث {time}',
  },
  '{n} events · updated {time}': {
    zero: 'لا أحداث · آخر تحديث {time}',
    one: 'حدث واحد · آخر تحديث {time}',
    two: 'حدثان · آخر تحديث {time}',
    few: '{n} أحداث · آخر تحديث {time}',
    many: '{n} حدثًا · آخر تحديث {time}',
    other: '{n} حدث · آخر تحديث {time}',
  },
  'Update {name} now': 'تحديث {name} الآن',
  'Remove {name}? Its events and unfinished tasks are removed from {app}.': 'هل تريد إزالة {name}؟ ستُزال أحداثه ومهامه غير المنجزة من {app}.',
  'As tasks': 'كمهام',
  'As events': 'كأحداث',

  // Music
  Music: 'الموسيقى',
  'One-tap playlists on the hub. Each opens in the app it’s from: YouTube Music, Spotify or Apple Music.':
    'قوائم تشغيل بلمسة واحدة في الرئيسية. تُفتح كل منها في تطبيقها: YouTube Music أو Spotify أو Apple Music.',
  'Playlist buttons are hidden. Choose a music app under What’s in {app} to show them.': 'أزرار قوائم التشغيل مخفية. اختر تطبيق موسيقى ضمن «ما يضمه {app}» لإظهارها.',
  'Name (Gym)': 'الاسم (مثلًا: الرياضة)',
  'Playlist name': 'اسم قائمة التشغيل',
  'Playlist link': 'رابط قائمة التشغيل',
  'That isn’t a YouTube Music, Spotify or Apple Music link. Copy it from the app’s Share menu.':
    'هذا ليس رابطًا من YouTube Music أو Spotify أو Apple Music. انسخه من قائمة المشاركة في التطبيق.',
  '{service} link: it opens in {service}.': 'رابط {service}: سيُفتح في {service}.',
  'How to copy a playlist link': 'كيفية نسخ رابط قائمة التشغيل',
  '{steps} Then paste it above.': '{steps} ثم الصقه في الأعلى.',
  // COPY_LINK_HELP in connect/music.ts, shown with t()
  'Open the playlist, tap ⋮ (or Share), then Copy link.': 'افتح قائمة التشغيل، واضغط ⋮ (أو «مشاركة»)، ثم «نسخ الرابط».',
  'Open the playlist, tap ⋯ → Share → Copy link.': 'افتح قائمة التشغيل، واضغط ⋯ ← «مشاركة» ← «نسخ الرابط».',
  'Open the playlist, tap ⋯ → Share → Copy Link. On a Mac: ⋯ → Share → Copy Link.':
    'افتح قائمة التشغيل، واضغط ⋯ ← «مشاركة» ← «نسخ الرابط». على Mac: ⋯ ← «مشاركة» ← «نسخ الرابط».',
  '{name}, opens in {provider}': '{name}، يُفتح في {provider}',

  // Whoop and the hub sections, in Settings
  'Needs the {app} server.': 'يحتاج إلى خادم {app}.',
  'Not set up on the {app} server yet.': 'لم يُعدّ على خادم {app} بعد.',
  'Connected.': 'متصل.',
  'Not connected.': 'غير متصل.',
  'Recovery, sleep, strain and workouts. Whoop only lets apps read data, so workouts are logged in {app}.':
    'التعافي والنوم والإجهاد والتمارين. لا يسمح Whoop للتطبيقات إلا بقراءة البيانات، لذا تُسجَّل التمارين في {app}.',
  'Choose and order sections': 'اختيار الأقسام وترتيبها',
  'Show what matters on this device’s hub.': 'اعرض ما يهمك في رئيسية هذا الجهاز.',

  // Weather on the hub
  '{weather}, high {high}°, low {low}°, {rain}% rain': '{weather}، العظمى {high}°، الصغرى {low}°، احتمال المطر {rain}٪',
  '{weather}, high {high}°, low {low}°': '{weather}، العظمى {high}°، الصغرى {low}°',
  '{place}: {weather}': '{place}: {weather}',

  // A deadline found in an email
  'Reading it for you…': 'جارٍ قراءتها لك…',
  'From an email from {name}: “{subject}”': 'من رسالة بريد من {name}: «{subject}»',
  'Found a deadline: {title}, {when} at {time}.': 'وُجد موعد نهائي: {title}، {when} الساعة {time}.',
  'Found a deadline: {title}, {when}.': 'وُجد موعد نهائي: {title}، {when}.',
  'In your tasks': 'في مهامك',

  // Email settings
  'Disconnect Gmail? {app} stops showing and sending its email, and Google Calendar access is removed too.':
    'هل تريد فصل Gmail؟ سيتوقف {app} عن عرض بريده وإرساله، وسيُزال الوصول إلى تقويم Google أيضًا.',
  'Disconnect {name}? {app} stops showing and sending its email.': 'هل تريد فصل {name}؟ سيتوقف {app} عن عرض بريده وإرساله.',
  Connected: 'متصل',
  'Not connected': 'غير متصل',
  'Write and polish in {app}, then it opens in Outlook to send': 'اكتب ونقّح في {app}، ثم تُفتح الرسالة في Outlook لإرسالها',
  'Not set up on the {app} server yet': 'لم يُعدّ على خادم {app} بعد',
  Disconnect: 'فصل',
  Connect: 'ربط',
  'Sign emails as': 'توقيع الرسائل باسم',
  'Your first name': 'اسمك الأول',
  'AI writing is on (Claude).': 'الكتابة بالذكاء الاصطناعي مفعّلة (Claude).',
  'AI writing turns on once you add your Claude API key in Settings → Connections → AI.': 'تُفعَّل الكتابة بالذكاء الاصطناعي بعد أن تضيف مفتاح Claude API الخاص بك من الإعدادات ← الاتصالات ← الذكاء الاصطناعي.',

  // Coach
  Coach: 'المدرب',
  'Go to bed about {time} earlier tonight.': 'نم الليلة أبكر بنحو {time}.',
  'Claude’s take': 'رأي Claude',
  'Asking Claude…': 'جارٍ سؤال Claude…',
  'Ask Claude': 'اسأل Claude',
  'Ask Claude (offline)': 'اسأل Claude (دون اتصال)',
  'General guidance from your numbers, not medical advice.': 'إرشادات عامة مبنية على أرقامك، وليست نصيحة طبية.',

  // Whoop
  'Couldn’t start connecting to Whoop.': 'تعذّر بدء الربط مع Whoop.',
  'Disconnect Whoop? {app} stops showing your recovery, sleep and strain. You can connect again any time.':
    'هل تريد فصل Whoop؟ سيتوقف {app} عن عرض التعافي والنوم والإجهاد. يمكنك الربط مجددًا في أي وقت.',
  'Couldn’t disconnect Whoop.': 'تعذّر فصل Whoop.',
  'Needs the {app} server': 'يحتاج إلى خادم {app}',
  'Whoop links up through the {app} server (it keeps the Whoop sign-in safe), and this copy of {app} isn’t connected to one.':
    'يُربط Whoop عبر خادم {app} (الذي يحفظ تسجيل دخولك إلى Whoop بأمان)، وهذه النسخة من {app} غير متصلة بخادم.',
  'Checking Whoop…': 'جارٍ التحقق من Whoop…',
  'One moment.': 'لحظة واحدة.',
  'Whoop isn’t set up yet': 'لم يُعدّ Whoop بعد',
  'It needs a Whoop developer app — {app} will walk you through it.': 'يحتاج إلى تطبيق مطوّر من Whoop، وسيرشدك {app} خطوة بخطوة.',
  'See your recovery, sleep and strain here and on the hub, and your Whoop workouts next to the ones you log.':
    'اطّلع على التعافي والنوم والإجهاد هنا وفي الرئيسية، وعلى تمارين Whoop بجانب التمارين التي تسجلها.',
  'You’ll sign in on Whoop’s site and come straight back. {app} can only read your data.': 'ستسجّل الدخول في موقع Whoop ثم تعود مباشرة. لا يستطيع {app} إلا قراءة بياناتك.',
  'Opening Whoop…': 'جارٍ فتح Whoop…',
  'Refresh Whoop': 'تحديث Whoop',
  'Disconnect Whoop': 'فصل Whoop',
  'Not updated yet': 'لم يُحدَّث بعد',
  'Updated {day} {time}': 'آخر تحديث {day} {time}',
  'From {day}': 'من {day}',
  HRV: 'HRV',
  '{n} ms': '{n} ملّي ثانية',
  'Resting HR': 'نبض الراحة',
  'Skin temp': 'حرارة الجلد',
  'No recovery yet. It shows once Whoop has scored your sleep.': 'لا توجد بيانات تعافٍ بعد. ستظهر بعد أن يقيّم Whoop نومك.',
  Performance: 'الأداء',
  Needed: 'المطلوب',
  Efficiency: 'الكفاءة',
  'No sleep recorded yet.': 'لم يُسجَّل نوم بعد.',
  'Strain today': 'إجهاد اليوم',
  'Out of': 'من أصل',
  'Avg HR': 'متوسط النبض',
  'No strain yet today.': 'لا إجهاد مسجّل اليوم بعد.',
  'Recent Whoop workouts': 'تمارين Whoop الأخيرة',
  'No workouts recorded lately.': 'لم تُسجَّل تمارين مؤخرًا.',
  strain: 'الإجهاد',

  // Task steps and revision topics
  'Suggestions need the {app} server, which isn’t set up in this version.': 'تحتاج الاقتراحات إلى خادم {app}، وهو غير مُعدّ في هذا الإصدار.',
  'You’re offline. Try again when you’re connected.': 'أنت دون اتصال. حاول مرة أخرى عند الاتصال.',
  'Claude couldn’t find topics in that. Try pasting the syllabus or a list of lectures.': 'لم يجد Claude مواضيع في ذلك. جرّب لصق المنهج أو قائمة المحاضرات.',

  // Bank link
  'Your bank is linked. Getting your transactions…': 'تم ربط بنكك. جارٍ جلب معاملاتك…',
  'Your bank wasn’t linked: you cancelled or didn’t allow access.': 'لم يتم ربط بنكك: أُلغيت العملية أو لم يُسمح بالوصول.',
  'Couldn’t finish linking your bank. Try again.': 'تعذّر إكمال ربط بنكك. حاول مرة أخرى.',
  'That took too long. Try linking again.': 'استغرق ذلك وقتًا طويلًا. حاول الربط مرة أخرى.',
  'No accounts were shared. Link again and tick your accounts.': 'لم تُشارَك أي حسابات. اربط مجددًا وحدّد حساباتك.',
  'Access ends {date}': 'ينتهي الوصول في {date}',
  'Access ends {date} (today). Link again to keep it going.': 'ينتهي الوصول في {date} (اليوم). اربط مجددًا ليستمر.',
  'Access ends {date} (in {n} days). Link again to keep it going.': {
    zero: 'ينتهي الوصول في {date} (اليوم). اربط مجددًا ليستمر.',
    one: 'ينتهي الوصول في {date} (بعد يوم). اربط مجددًا ليستمر.',
    two: 'ينتهي الوصول في {date} (بعد يومين). اربط مجددًا ليستمر.',
    few: 'ينتهي الوصول في {date} (بعد {n} أيام). اربط مجددًا ليستمر.',
    many: 'ينتهي الوصول في {date} (بعد {n} يومًا). اربط مجددًا ليستمر.',
    other: 'ينتهي الوصول في {date} (بعد {n} يوم). اربط مجددًا ليستمر.',
  },
  'Your bank': 'بنكك',
  '{name} is linked': 'تم ربط {name}',
  '{name} link ended': 'انتهى ربط {name}',
  'Connect your bank': 'اربط بنكك',
  'Synced {when}': 'تمت المزامنة {when}',
  'Synced {when} · {n} added': {
    zero: 'تمت المزامنة {when} · لم تُضف معاملات',
    one: 'تمت المزامنة {when} · أُضيفت معاملة واحدة',
    two: 'تمت المزامنة {when} · أُضيفت معاملتان',
    few: 'تمت المزامنة {when} · أُضيفت {n} معاملات',
    many: 'تمت المزامنة {when} · أُضيفت {n} معاملة',
    other: 'تمت المزامنة {when} · أُضيفت {n} معاملة',
  },
  'Not synced yet.': 'لم تتم المزامنة بعد.',
  'Banks ask you to re-approve every few months. Link again to keep it syncing.': 'تطلب البنوك إعادة الموافقة كل بضعة أشهر. اربط مجددًا لتستمر المزامنة.',
  'For banks in the UK and Europe. New spending shows up by itself. Read-only.': 'للبنوك في المملكة المتحدة وأوروبا. يظهر الإنفاق الجديد تلقائيًا. للقراءة فقط.',
  'Is your bank somewhere else? Import a CSV statement instead.': 'هل بنكك في بلد آخر؟ استورد كشف حساب CSV بدلًا من ذلك.',
  'Choose a country': 'اختر بلدًا',
  'Its name as the bank writes it, e.g. ING or Monzo.': 'اسمه كما يكتبه البنك، مثل ING أو Monzo.',
  'Your bank’s name': 'اسم بنكك',
  'Almost ready: the {app} server still needs its bank-link key.': 'اقتربنا: ما زال خادم {app} يحتاج إلى مفتاح ربط البنوك.',
  'Link again': 'إعادة الربط',
  'Unlink {name}? New transactions stop coming in. The ones already in Money stay.': 'هل تريد إلغاء ربط {name}؟ ستتوقف المعاملات الجديدة عن الوصول، وتبقى الموجودة في المال.',
  '{n} new transactions added.': {
    zero: 'لم تُضف معاملات جديدة.',
    one: 'أُضيفت معاملة جديدة واحدة.',
    two: 'أُضيفت معاملتان جديدتان.',
    few: 'أُضيفت {n} معاملات جديدة.',
    many: 'أُضيفت {n} معاملة جديدة.',
    other: 'أُضيفت {n} معاملة جديدة.',
  },
  'Up to date.': 'كل شيء محدّث.',

  // Server answers, worded by what went wrong
  'This connection needs signing in again. Connect it again, then try again.': 'يحتاج هذا الاتصال إلى تسجيل الدخول من جديد. اربطه مجددًا، ثم حاول مرة أخرى.',
  'That wasn’t allowed.': 'لم يُسمح بذلك.',
  'That’s no longer there.': 'لم يعد ذلك موجودًا.',
  'Too many requests at once. Wait a minute and try again.': 'طلبات كثيرة في وقت واحد. انتظر دقيقة وحاول مرة أخرى.',
  'The service didn’t answer properly. Try again in a moment.': 'لم تستجب الخدمة كما ينبغي. حاول مرة أخرى بعد لحظات.',
  'This isn’t available on the {app} server right now. Try again later.': 'هذا غير متاح على خادم {app} حاليًا. حاول لاحقًا.',

  // Google Calendar settings
  'Gmail is connected ({email}). Allow calendar access to see your events here too.': 'Gmail مربوط ({email}). اسمح بالوصول إلى التقويم لترى أحداثك هنا أيضًا.',
  'See and change your Google Calendar events in {app}.': 'اعرض أحداث تقويم Google وعدّلها في {app}.',
  '{account} · view only': '{account} · للعرض فقط',
  'Stop using Google Calendar? Its events leave {app} (they stay in Google). Gmail stays connected.':
    'هل تريد التوقف عن استخدام تقويم Google؟ ستُزال أحداثه من {app} (وتبقى في Google)، ويبقى Gmail مربوطًا.',
  'Stop using Google Calendar? Its events leave {app} (they stay in Google) and {app}’s access to your Google account is removed.':
    'هل تريد التوقف عن استخدام تقويم Google؟ ستُزال أحداثه من {app} (وتبقى في Google)، وسيُزال وصول {app} إلى حسابك في Google.',
  'Google Calendar is off': 'تم إيقاف تقويم Google',
  'Google Calendar': 'تقويم Google',
  'Show in {app}': 'العرض في {app}',
  'Events from the calendars you pick, a month back to six months ahead.': 'أحداث التقويمات التي تختارها، من شهر مضى إلى ستة أشهر قادمة.',
  'Show Google Calendar in {app}': 'عرض تقويم Google في {app}',
  '{app} can show your events but not change them.': 'يستطيع {app} عرض أحداثك لكن لا يستطيع تعديلها.',
  'Allow editing': 'السماح بالتعديل',
  Calendars: 'التقويمات',
  'Update calendars now': 'تحديث التقويمات الآن',
  'View only': 'للعرض فقط',
  'Show {name}': 'عرض {name}',
  'No calendars yet. Tap update to look again.': 'لا توجد تقويمات بعد. اضغط زر التحديث للبحث مجددًا.',
  'New events go to': 'تُضاف الأحداث الجديدة إلى',
  'You can still pick when you add one.': 'ويمكنك الاختيار عند إضافة كل حدث.',
  'Your calendar link “{name}” is the same calendar, so {app} hides its events. You can remove the link.':
    'رابط التقويم «{name}» هو التقويم نفسه، لذا يخفي {app} أحداثه. يمكنك إزالة الرابط.',
  'Stop using Google Calendar': 'التوقف عن استخدام تقويم Google',
  'You’re offline. Changes to Google Calendar wait until you’re back online.': 'أنت دون اتصال. تنتظر التغييرات على تقويم Google حتى تعود متصلًا.',
  'Updated at {time}': 'آخر تحديث الساعة {time}',
  'Updated {day} at {time}': 'آخر تحديث {day} الساعة {time}',

  // Email
  'Couldn’t check your email accounts.': 'تعذّر التحقق من حسابات بريدك.',
  'Couldn’t load emails.': 'تعذّر تحميل الرسائل.',
  'Allow the microphone for {app} to talk to it.': 'اسمح لـ{app} باستخدام الميكروفون لتتحدث إليه.',
  'Couldn’t hear that. Try again.': 'لم أسمع ذلك جيدًا. حاول مرة أخرى.',
  Unknown: 'غير معروف',
}
