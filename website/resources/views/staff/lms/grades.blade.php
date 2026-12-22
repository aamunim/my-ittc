@extends('staff.layout')
@section('title', 'LMS: নম্বর ও ফল')
@php use App\Support\{Gradebook, Local}; @endphp
@section('content')
    <div class="title"><h1>নম্বর ও ফল</h1>@if ($rows?->isNotEmpty())<a class="btn line" href="{{ route('staff.lms.grades.excel', [$of, $batch]) }}"><x-icon name="down"/>Excel নামান</a>@endif</div>
    <form class="find lmsfind"><select name="subject" aria-label="বিষয়" data-go><option value="">বিষয় বাছুন</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of?->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><select name="batch" aria-label="ব্যাচ" data-go><option value="">ব্যাচ বাছুন</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch?->id === $b->id)>{{ $b->label() }}</option>@endforeach</select><noscript><button class="btn line">দেখান</button></noscript></form>
    @if (! $rows)<p>বিষয় আর ব্যাচ বাছলে নম্বরের তালিকা আসবে।</p>
    @elseif ($rows->isEmpty())<p>এই ব্যাচে এখনো কেউ নেই।</p>
    @else
        <p>হালকা রঙের নম্বর অ্যাসাইনমেন্ট আর কুইজ থেকে নিজে হিসাব করা। ঘরে কিছু লিখলে সেটাই ধরা হবে। শেষ তারিখের মধ্যে জমা না দিলে ০।</p>
        <form method="post" action="{{ route('staff.lms.grades.save', [$of, $batch]) }}" data-guard>@csrf @method('PUT')<div class="box">@include('learn.parts.grades')</div><div class="save"><button class="btn">সেভ করুন</button></div></form>{{ $rows->links('parts.pages') }}
        @php $ready = $all->filter(fn ($r) => $r->total !== null && (! $r->grade?->published || $r->changed)); $changed = $ready->where('changed', true)->count(); $gaps = $all->whereNull('total')->count(); @endphp
        <section class="box lms"><h2>ফল প্রকাশ</h2>
            <p>{{ collect([$ready->isEmpty() ? 'এখন নতুন কিছু প্রকাশ করার নেই।' : Local::digits($ready->count()).' জনের ফল প্রকাশ হবে।', $changed ? 'এর মধ্যে '.Local::digits($changed).' জনেরটা আগের প্রকাশিত নম্বর বদলাবে।' : null, $gaps ? Local::digits($gaps).' জনের কোনো ঘর ফাঁকা, তাঁদেরটা প্রকাশ হবে না।' : null])->filter()->join(' ') }} আগে সেভ করে নিন।</p>
            @if ($ready->isNotEmpty())<form method="post" action="{{ route('staff.lms.grades.publish', [$of, $batch]) }}" data-ask="ফল প্রকাশ করবেন? ছাত্ররা সাথে সাথে দেখতে পাবেন।">@csrf @if ($changed)<div class="field"><label for="why">নম্বর বদলের কারণ</label><input id="why" name="why" value="{{ old('why') }}" maxlength="300" required></div>@endif<button class="btn blue">ফল প্রকাশ করুন</button></form>@endif</section>
        <details class="box lms" @if ($errors->has('split')) open @endif><summary>এই বিষয়ের নম্বরের ভাগ{{ $of->split ? ' (আলাদা করা)' : ' (সাধারণ)' }}</summary>
            <form method="post" action="{{ route('staff.lms.grades.split', $of) }}">@csrf @method('PUT') @include('staff.lms.split')<p>যোগফল ১০০ হতে হবে। যে ভাগ লাগবে না সেখানে ০।</p><button class="btn">ভাগ সেভ করুন</button> @if ($of->split)<button class="btn line" name="common" value="1" formnovalidate>সাধারণ ভাগে ফিরুন</button>@endif</form></details>
    @endif
    @if ($changes->isNotEmpty())<section class="box lms"><h2>প্রকাশের পর যা বদলেছে</h2><ul class="records">@foreach ($changes as $c)<li><div class="grow"><b>{{ $c->student->name }}, {{ $c->what }}: {{ Local::digits($c->was) }} থেকে {{ Local::digits($c->now ?? 'ফাঁকা') }}</b><small>{{ collect([$c->who, Local::date($c->created_at), $c->why ? 'কারণ: '.$c->why : null])->filter()->join(', ') }}</small></div></li>@endforeach</ul></section>@endif
@endsection
