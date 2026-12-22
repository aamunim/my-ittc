@extends('staff.layout')
@section('title', $class->exists ? 'ক্লাস বদলান' : 'নতুন ক্লাস')
@php use App\Support\{Learn, Local}; $c = $class; $every = old('every', $c->on_day ? 'once' : 'week'); $off = $day ? $c->offs->first(fn ($o) => $o->day->toDateString() === $day) : null; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.routine') }}">রুটিন</a></p>
    <h1>{{ $c->exists ? $c->subject->t('name') : 'নতুন ক্লাস' }}</h1>
    @if ($day)
        <section class="box lms"><h2>{{ Learn::day(\Carbon\CarbonImmutable::parse($day)) }}, {{ Local::date(\Carbon\CarbonImmutable::parse($day)) }}</h2>
            <form class="line-form" method="post" action="{{ route('staff.lms.class.off', $c) }}">@csrf<input type="hidden" name="day" value="{{ $day }}">
                @if ($off)<p>এই দিনের ক্লাস বাতিল{{ $off->why ? ': '.$off->why : '' }}।</p><button class="btn" name="back" value="1">আবার হবে</button>
                @else<label>বাতিলের কারণ (ঐচ্ছিক)<input name="why" maxlength="200"></label><button class="btn">শুধু এই দিনের ক্লাস বাতিল করুন</button>@endif</form></section>
    @endif
    <form method="post" action="{{ route('staff.lms.class', array_filter([$c->id])) }}" data-guard>
        @csrf
        <fieldset>
            <label class="fld"><span>বিষয়</span><select name="subject_id" required><option value="">বেছে দিন</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $c->subject_id) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
            <label class="fld"><span>ব্যাচ</span><select name="batch_id"><option value="">বিষয়ের সব ব্যাচ</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $c->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
            <label class="fld"><span>কে নেবেন</span><select name="teacher_id"><option value="">বিষয়ের শিক্ষক</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $c->teacher_id) === $t->id)>{{ $t->name }}</option>@endforeach</select></label>
            <label class="fld"><span>কবে</span><select name="every" data-kind><option value="week" @selected($every === 'week')>প্রতি সপ্তাহে</option><option value="once" @selected($every === 'once')>শুধু এক দিন (বাড়তি ক্লাস)</option></select></label>
            <label class="fld" data-for="week"><span>বার</span><select name="weekday">@foreach (App\Models\Learn\ClassTime::WEEK as $d)<option value="{{ $d }}" @selected((int) old('weekday', $c->weekday) === $d)>{{ Learn::day($d) }}</option>@endforeach</select></label>
            <label class="fld" data-for="once"><span>দিন</span><input type="date" name="on_day" value="{{ old('on_day', $c->on_day?->toDateString()) }}"></label>
            <div class="two-of"><label class="fld"><span>শুরু</span><input type="time" name="starts_at" value="{{ old('starts_at', $c->starts_at) }}" required></label><label class="fld"><span>শেষ</span><input type="time" name="ends_at" value="{{ old('ends_at', $c->ends_at) }}" required></label></div>
            <label class="fld"><span>কক্ষ</span><input name="room" value="{{ old('room', $c->room) }}" maxlength="100"></label>
            <label class="fld"><span>অনলাইন ক্লাস হলে লিংক</span><input name="link" value="{{ old('link', $c->link) }}" placeholder="https://meet.google.com/…" maxlength="500"></label>
        </fieldset>
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
    @if ($c->exists)<form method="post" action="{{ route('staff.lms.class.delete', $c) }}" data-ask="রুটিন থেকে ক্লাসটা একেবারে মুছবেন?">@csrf @method('DELETE')<button class="link">রুটিন থেকে মুছুন</button></form>@endif
@endsection
