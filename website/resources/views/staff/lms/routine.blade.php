@extends('staff.layout')
@section('title', 'LMS: রুটিন')
@php use App\Support\{Learn, Local}; use App\Models\Learn\ClassTime; @endphp
@section('content')
    <div class="title"><h1>রুটিন</h1>@if ($subjects)<a class="btn blue" href="{{ route('staff.lms.class', array_filter(['batch' => $batch])) }}"><x-icon name="plus"/>ক্লাস যোগ করুন</a>@endif</div>
    @if (! $subjects)<p>আগে <a href="{{ route('staff.lms.subjects') }}">একটা বিষয়</a> যোগ করুন।</p>@else
        <form class="find lmsfind" role="search"><input type="hidden" name="from" value="{{ $from->toDateString() }}">
            <select name="batch" aria-label="ব্যাচ" data-go><option value="">সব ব্যাচ</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch === $b->id)>{{ $b->label() }}</option>@endforeach</select></form>
        <p class="weeks"><a href="{{ route('staff.lms.routine', array_filter(['batch' => $batch, 'from' => $from->subWeek()->toDateString()])) }}">আগের সপ্তাহ</a> <b>{{ Local::shortDate($from) }} থেকে {{ Local::shortDate($from->addDays(6)) }}</b> <a href="{{ route('staff.lms.routine', array_filter(['batch' => $batch, 'from' => $from->addWeek()->toDateString()])) }}">পরের সপ্তাহ</a></p>
        <p class="hint">কোনো ক্লাসে চাপলে সেটা বদলানো বা ওই দিনের জন্য বাতিল করা যায়।</p>
        <div class="box over"><div class="wk">
            @foreach ($days as $date => $classes)
                @php $day = \Carbon\CarbonImmutable::parse($date); @endphp
                <div @class(['today' => $day->isToday()])><h3>{{ Learn::day($day) }}<small>{{ Local::shortDate($day) }}</small></h3>
                    @foreach ($classes as $c)
                        <a @class(['hol' => $c->off]) href="{{ route('staff.lms.class', [$c, 'day' => $date]) }}"><small>{{ ClassTime::time($c->starts_at) }}{{ $c->place() ? ', '.$c->place() : '' }}</small><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$c->batch?->label(), $c->takenBy()])->filter()->join(', ') }}</small>@if ($c->off)<em class="tag r">বাতিল{{ $c->off->why ? ': '.$c->off->why : '' }}</em>@elseif ($c->on_day)<em class="tag b">শুধু এই দিন</em>@endif</a>
                    @endforeach
                </div>
            @endforeach
        </div></div>
        <section class="box lms gap"><h2>ছুটির দিন</h2><p>ওই দিনের সব ক্লাস একসাথে বাতিল হবে।</p>
            <form class="line-form" method="post" action="{{ route('staff.lms.holiday') }}" data-ask="ওই দিনের সব ক্লাস বাতিল করবেন?">@csrf<label>দিন<input type="date" name="day" value="{{ old('day') }}" required></label><label>কারণ<input name="why" maxlength="200" placeholder="যেমন: বিজয় দিবস"></label><button class="btn">সব ক্লাস বাতিল করুন</button></form></section>
    @endif
@endsection
