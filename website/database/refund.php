<?php

// The refund policy as it is first put on the site, switched off, for the owner to read.
$english = <<<'H'
<p>This policy says when Ideal Teachers' Training College (ITTC) gives back a fee that was paid, and how.</p>
<h2>Given back in full</h2>
<ul><li>The same fee was paid twice.</li>
<li>More money was taken than was owed.</li>
<li>Money was taken online but the payment failed, and the gateway has not returned it by itself.</li>
<li>The college could not start the course, or cancelled it.</li></ul>
<h2>Leaving after admission</h2>
<p>Admission and course fees are normally not given back once admission is complete. Someone who has to leave for a serious reason may apply in writing. The college decides on each application, and what has already been paid to the National University cannot be given back.</p>
<h2>How to ask</h2>
<p>Write to the office within 30 days of the payment, through the contact page or in person, with your name, roll number, the receipt or transaction number, and the reason.</p>
<h2>When and how it comes</h2>
<p>The office answers within 7 working days. When it is agreed, the money goes back the way it was paid within 7 to 10 working days; a bank or mobile banking company may take a little longer. For a fee paid in cash, it is given by cheque, bank or at the office. A charge the gateway has kept may be left out, unless the mistake was ours.</p>
<h2>Changes</h2>
<p>When this policy changes, the new one is put on this page.</p>
H;
$bangla = <<<'H'
<p>দেওয়া ফি কখন ও কীভাবে ফেরত দেওয়া হয়, আইডিয়াল টিচার্স ট্রেনিং কলেজের (ITTC) সেই নিয়ম এখানে বলা আছে।</p>
<h2>যখন পুরো টাকা ফেরত হয়</h2>
<ul><li>একই ফি দুইবার দেওয়া হলে।</li>
<li>পাওনার চেয়ে বেশি টাকা নেওয়া হলে।</li>
<li>অনলাইনে টাকা কেটেছে কিন্তু পেমেন্ট হয়নি, আর গেটওয়ে নিজে থেকে ফেরত দেয়নি।</li>
<li>কলেজ কোর্স শুরু করতে না পারলে বা বাতিল করলে।</li></ul>
<h2>ভর্তির পর চলে গেলে</h2>
<p>ভর্তি শেষ হলে ভর্তি ও কোর্স ফি সাধারণত ফেরত হয় না। গুরুতর কারণে চলে যেতে হলে লিখিত আবেদন করা যায়। প্রতিটি আবেদন কলেজ আলাদা করে দেখে, আর জাতীয় বিশ্ববিদ্যালয়ে যা জমা হয়ে গেছে তা ফেরত দেওয়া যায় না।</p>
<h2>কীভাবে আবেদন করবেন</h2>
<p>পেমেন্টের ৩০ দিনের মধ্যে যোগাযোগ পাতা থেকে বা সরাসরি অফিসে লিখুন: নাম, রোল, রসিদ বা লেনদেনের নম্বর, আর কারণ।</p>
<h2>কত দিনে, কীভাবে</h2>
<p>অফিস ৭ কর্মদিবসের মধ্যে জানায়। অনুমোদন হলে ৭ থেকে ১০ কর্মদিবসের মধ্যে, যে পথে টাকা এসেছিল সেই পথেই ফেরত যায়; ব্যাংক বা মোবাইল ব্যাংকিংয়ে একটু বেশি সময় লাগতে পারে। নগদে দেওয়া ফি চেক, ব্যাংক বা অফিস থেকে ফেরত দেওয়া হয়। ভুল আমাদের না হলে গেটওয়ের কেটে রাখা চার্জ বাদ যেতে পারে।</p>
<h2>বদল হলে</h2>
<p>নীতি বদলালে নতুনটি এই পাতায় দেওয়া হবে।</p>
H;

return ['body' => preg_replace('/>\s+</', '><', $bangla), 'body_en' => preg_replace('/>\s+</', '><', $english)];
