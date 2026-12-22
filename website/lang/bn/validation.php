<?php

return [
    'after_or_equal' => 'শেষ তারিখ শুরুর তারিখের আগে হতে পারে না।',
    'required' => ':attribute দিন।',
    'required_without' => ':attribute অন্তত একটা ভাষায় দিন।',
    'email' => ':attribute ঠিক নয়।',
    'url' => ':attribute https:// দিয়ে শুরু হবে।',
    'regex' => ':attribute ঠিক নয়।',
    'unique' => ':attribute আগেই ব্যবহার হয়েছে। অন্য একটা দিন।',
    'not_in' => ':attribute এই নামে দেওয়া যাবে না। অন্য একটা দিন।',
    'in' => ':attribute ঠিক নয়।',
    'integer' => ':attribute শুধু সংখ্যা হবে।',
    'date_format' => ':attribute ঠিক নয়।',
    'file' => ':attribute আপলোড হয়নি। আবার চেষ্টা করুন।',
    'uploaded' => ':attribute আপলোড হয়নি। ফাইলটা হয়তো খুব বড়।',
    'min' => ['numeric' => ':attribute অন্তত :min হবে।'],
    'max' => [
        'numeric' => ':attribute :max-এর বেশি হবে না।',
        'string' => ':attribute :max অক্ষরের বেশি হবে না।',
        'file' => ':attribute ২০ MB-র বেশি হবে না।',
    ],
    'attributes' => [
        'name' => 'নাম', 'contact' => 'ফোন বা ইমেইল', 'body' => 'বার্তা', 'email' => 'ইমেইল', 'password' => 'পাসওয়ার্ড', 'file' => 'ফাইল',
    ],
];
