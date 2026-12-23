{{-- A question in a list, or alone on its page ($whole). --}}
@php $whole ??= false; $teacher = $me->isTeacher(); $shown = $whole ? $q->answers : $q->answers->take(1); @endphp
<li class="q {{ $q->subject->colour() }}">
    <b>@if ($whole){{ $q->body }}@else<a href="{{ route('learn.question', $q->id) }}">{{ Str::limit($q->body, 220) }}</a>@endif</b>
    <small>@if ($q->is_pinned)<span class="tag y">{{ __('Pinned') }}</span> @endif{{ collect([$q->by(), $q->subject->t('name'), $q->lesson?->t('title'), App\Support\Local::shortDate($q->created_at)])->filter()->join(', ') }}</small>
    @foreach ($shown as $a)
        <div class="ans{{ $a->is_best ? ' best' : '' }}">
            @if ($a->is_best)<span class="tag g">{{ __('Best answer') }}</span>@endif
            <div class="prose">{{ App\Support\Learn::text($whole ? $a->body : Str::limit((string) $a->body, 260)) }}</div>
            @if ($a->voice_id)<audio class="hear" controls preload="none" src="{{ route('learn.answer.voice', $a->id) }}"></audio>@endif
            <small>{{ $a->by() }}, {{ App\Support\Local::shortDate($a->created_at) }}</small>
            @if ($whole && $teacher)
                <form method="post" action="{{ route('learn.answer.best', [$q->id, $a->id]) }}">@csrf <button class="lk">{{ $a->is_best ? __('Not the best after all') : __('Mark as best') }}</button></form>
                <form method="post" action="{{ route('learn.question.remove', [$q->id, $a->id]) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete') }}</button></form>
            @endif
        </div>
    @endforeach
    <div class="row">
        @if ($teacher)
            @unless ($whole)<a class="btn sm {{ $q->answers->isEmpty() ? '' : 'line' }}" href="{{ route('learn.question', $q->id) }}">{{ __('Answer') }}</a>@endunless
            <form method="post" action="{{ route('learn.question.pin', $q->id) }}">@csrf <button class="lk">{{ $q->is_pinned ? __('Unpin') : __('Pin for all') }}</button></form>
            @if ($whole)<form method="post" action="{{ route('learn.question.remove', $q->id) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the question') }}</button></form>@endif
            @if ($q->others_count)<small>{{ trans_choice(':n more asks this|:n more ask this', $q->others_count, ['n' => App\Support\Local::digits($q->others_count)]) }}</small>@endif
        @elseif ($q->student_id === $me->id)
            @if ($q->others_count)<small>{{ trans_choice(':n more asks this|:n more ask this', $q->others_count, ['n' => App\Support\Local::digits($q->others_count)]) }}</small>@endif
            @if ($whole && $q->answers->isEmpty())<form method="post" action="{{ route('learn.question.withdraw', $q->id) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the question') }}</button></form>@endif
        @else
            <form method="post" action="{{ route('learn.question.same', $q->id) }}">@csrf <button class="lk" aria-pressed="{{ $q->mine_count ? 'true' : 'false' }}">{{ $q->mine_count ? '✓ ' : '' }}{{ __('I have this too') }} ({{ App\Support\Local::digits($q->others_count) }})</button></form>
        @endif
        @if ($q->answers->isEmpty() && ! $teacher)<span class="tag">{{ __('Waiting for an answer') }}</span>@endif
        @if (! $whole && $q->answers->count() > 1)<a class="lk" href="{{ route('learn.question', $q->id) }}">{{ __('All :n answers', ['n' => App\Support\Local::digits($q->answers->count())]) }}</a>@endif
    </div>
</li>
