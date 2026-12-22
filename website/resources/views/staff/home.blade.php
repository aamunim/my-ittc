@extends('staff.layout')
@section('title', 'হোম পেজ')
@section('content')
    <h1>হোম পেজ</h1>
    <p>হাতল ধরে টেনে অংশগুলো ওপরে-নিচে করুন। কোনটা দেখাবে তা সুইচে ঠিক করুন, আর লেখা বা ছবি বদলাতে "সম্পাদনা"য় চাপুন।</p>
    <form method="post" action="{{ route('staff.home') }}" data-guard>
        @csrf @method('PUT')
        <div class="sections fixed"><div>
            <b class="grow">ওপরের বড় অংশ<small>শিরোনাম, বড় ছবি, ভর্তির খবর। সব সময় সবার ওপরে।</small></b>
            <a class="edit" href="{{ route('staff.section', 'hero') }}">সম্পাদনা</a>
        </div></div>
        <ol class="sections">
            @foreach ($sections as $key => $s)
                <li>
                    <button type="button" class="grip" aria-label="{{ $s['bn'] }}: টেনে সরান, বা ওপরে-নিচে তীর চাপুন"><svg viewBox="0 0 16 24" aria-hidden="true"><path d="M5 5h.01M11 5h.01M5 12h.01M11 12h.01M5 19h.01M11 19h.01"/></svg></button>
                    <b class="grow">{{ $s['bn'] }}<small>{{ $s['en'] }}</small></b>
                    <a class="edit" href="{{ route('staff.section', $key) }}">সম্পাদনা</a>
                    <input type="hidden" name="sections[{{ $key }}][show]" value="0">
                    <label class="switch"><input type="checkbox" role="switch" name="sections[{{ $key }}][show]" value="1" @checked($s['show'])><span class="sr">{{ $s['bn'] }} দেখান</span></label>
                    <input type="hidden" name="sections[{{ $key }}][position]" value="{{ $loop->iteration }}" data-position>
                </li>
            @endforeach
        </ol>
        <p class="hint">"সংখ্যায় কলেজ" আর "সাধারণ জিজ্ঞাসা" শুধু গ ডিজাইনে আসে। সংখ্যাগুলো সব সময় বড় ছবির ঠিক নিচে থাকে। রিভিউ, ছবি আর জিজ্ঞাসা দেখা যায় অন্তত একটা যোগ করলে। খ ডিজাইনে কোর্স ফি থাকে ভর্তির টিকিটেই।</p>
        <div class="save"><button class="btn">সেভ করুন</button>@include('staff.preview-buttons', ['to' => route('staff.home.preview')])</div>
    </form>
@endsection
