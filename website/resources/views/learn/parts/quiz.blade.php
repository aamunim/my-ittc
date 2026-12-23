{{-- A quiz in a list. --}}
@php
    $try = $me->isTeacher() ? null : $z->mine();
    [$word, $colour] = match (true) {
        $me->isTeacher() => [trans_choice(':n has taken it|:n have taken it', $z->attempts_count, ['n' => App\Support\Local::digits($z->attempts_count)]), ''],
        (bool) $try?->done_at => [$try->outOf(), 'g'],
        (bool) $try => [__('Go on'), 'y'],
        $z->isOpen() => [__('Start'), 'y'],
        $z->opens_at->isFuture() => [__('Soon'), ''],
        default => [__('Not taken'), 'r'],
    };
@endphp
<li><a href="{{ route('learn.quiz', $z->id) }}"><span class="ico {{ $colour }}"><x-icon name="quiz"/></span><span class="grow"><b>{{ $z->t('title') }}</b><small>{{ collect([$z->subject->t('name'), $me->isTeacher() ? $z->batch?->label() : null, $z->about()])->filter()->join(', ') }}</small></span>@if (! $z->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif<span class="tag {{ $colour }}">{{ $word }}</span></a></li>
