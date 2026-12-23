@extends('learn.layout')
@section('title', $task->t('title'))
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.work'), 'label' => __('Assignments')])
    <div class="row"><h1 class="grow">{{ $task->t('title') }}</h1><a class="btn line" href="{{ route('learn.task.edit', $task->id) }}">{{ __('Change') }}</a></div>
    <p class="sub">{{ collect([$task->subject->t('name'), $task->batch?->label(), __('Last day :day', ['day' => Local::date($task->due_on)])])->filter()->join(', ') }} @if (! $task->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif</p>
    <div class="two">
        <div class="stk">
            <section>
                @if ($drafts = $papers->where('state', 'draft')->count())<form class="fee okay" method="post" action="{{ route('learn.task.publish', $task->id) }}">@csrf<b class="grow">{{ trans_choice(':n mark is ready.|:n marks are ready.', $drafts, ['n' => Local::digits($drafts)]) }}</b><button class="btn sm">{{ __('Publish') }}</button></form>@endif
                <h2>{{ __('Papers') }} ({{ Local::digits($papers->count()) }})</h2>
                @if ($papers->isEmpty())<p>{{ __('No papers yet.') }}</p>@else
                    <ul class="ls">@foreach ($papers as $p)<li><a href="{{ route('learn.paper', $p->id) }}"><span class="av a{{ $p->student_id % 5 }}" aria-hidden="true">{{ mb_strtoupper(mb_substr($p->student->name, 0, 1)) }}</span><span class="grow"><b>{{ $p->student->name }}</b><small>{{ collect([$p->sentAt(), $p->late(), $p->times > 1 ? __('Done again') : null])->filter()->join(', ') }}</small></span>@if ($p->score !== null)<b>{{ $p->outOf() }}</b>@endif<span class="tag {{ $p->mark()[1] }}">{{ $p->mark()[0] }}</span></a></li>@endforeach</ul>
                @endif
            </section>
            @if ($missing->isNotEmpty())
                <details class="more"><summary>{{ __('Not submitted yet') }} ({{ Local::digits($missing->count()) }})</summary><ul class="ls">@foreach ($missing as $s)<li><div><b class="grow">{{ $s->name }}</b><small>{{ Local::digits($s->code) }}</small></div></li>@endforeach</ul></details>
            @endif
        </div>
        @include('learn.parts.what')
    </div>
@endsection
