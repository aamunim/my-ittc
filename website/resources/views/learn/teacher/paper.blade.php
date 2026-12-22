@extends('learn.layout')
@section('title', $paper->student->name)
@php
    use App\Support\Local;
    $task = $paper->task;
    $marks = old('marks', $paper->marks ?? []);
    $cut = $paper->cutNow();
    $pins = old('pins') ?? json_encode($paper->pins ?? []);
    $back = $paper->state === 'back';
@endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.task', $paper->task_id), 'label' => $task->t('title')])
    <div class="row"><h1 class="grow">{{ $paper->student->name }}</h1>@if ($left)<small>{{ trans_choice(':n more paper waits|:n more papers wait', $left, ['n' => Local::digits($left)]) }}</small>@endif</div>
    <p class="sub">{{ collect([Local::digits($paper->student->code), $paper->sentAt(), $paper->late(), $paper->times > 1 ? __('Done again') : null])->filter()->join(', ') }} <span class="tag {{ $paper->mark()[1] }}">{{ $paper->mark()[0] }}</span></p>
    @if ($back)
        <p class="say">{{ __('It went back to the trainee. You can mark it when it comes again.') }}</p>
        <div class="two">@include('learn.parts.marked', ['page' => fn ($f) => route('learn.paper.page', [$paper->id, $f->id])])<section><h2>{{ __('Comment') }}</h2>@include('learn.parts.comment')</section></div>
    @else
        <form class="gr" method="post" action="{{ route('learn.paper', $paper->id) }}" enctype="multipart/form-data" data-marking data-cut="{{ $cut }}" data-out="{{ __('Take this mark away') }}">
            @csrf
            <input type="hidden" name="sent" value="{{ $paper->sent_at->timestamp }}"><input type="hidden" name="pins" value="{{ $pins }}"><input type="hidden" name="no_voice" value="">
            <div>
                <div class="tl stay"><button type="button" data-tool="ok" aria-pressed="true">✓ {{ __('Right') }}</button><button type="button" data-tool="no" aria-pressed="false">✗ {{ __('Wrong') }}</button><button type="button" data-tool="c" aria-pressed="false">{{ __('Comment') }}</button><button type="button" class="lk" data-undo @if ($pins === '[]') hidden @endif>{{ __('Undo') }}</button><input data-words maxlength="200" placeholder="{{ __('Write it, then tap the paper') }}" aria-label="{{ __('Comment to place') }}" hidden></div>
                @include('learn.parts.marked', ['page' => fn ($f) => route('learn.paper.page', [$paper->id, $f->id]), 'pins' => $pins])
                <p><small>{{ __('Tap the paper to place the mark. Tap a mark to take it away.') }}</small></p>
            </div>
            <aside>
                <div><p class="mk"><span data-total></span><em> / {{ Local::digits($task->points()) }}</em></p>@if ($cut)<small>{{ __(':late, so :n% is cut.', ['late' => $paper->late(), 'n' => Local::digits($cut)]) }}</small>@endif</div>
                @foreach ($task->rubric as $i => [$what, $points])
                    <fieldset><legend>{{ $what }} <small>/ {{ Local::digits($points) }}</small></legend>
                        @if ($points <= 10)
                            <div class="pts">@for ($n = 0; $n <= $points; $n++)<label><input type="radio" name="marks[{{ $i }}]" value="{{ $n }}" data-point @checked(isset($marks[$i]) && (float) $marks[$i] === (float) $n)><span>{{ Local::digits($n) }}</span></label>@endfor</div>
                        @else<input type="number" name="marks[{{ $i }}]" value="{{ $marks[$i] ?? '' }}" min="0" max="{{ $points }}" step="0.5" inputmode="decimal" data-point aria-label="{{ $what }}">@endif</fieldset>
                @endforeach
                <div>
                    <label class="fld"><span>{{ __('Comment') }}</span><textarea name="comment" maxlength="5000">{{ old('comment', $paper->comment) }}</textarea></label>
                    <div class="chips">@foreach (['The examples are good.', 'Please write more clearly.', 'Name your sources.'] as $say)<button type="button" class="chip" data-say="{{ __($say) }}">{{ __($say) }}</button>@endforeach</div>
                    <div class="voice"><button type="button" class="chip" data-talk aria-pressed="false" data-stop="{{ __('Stop') }}" data-again="{{ __('Record again') }}" data-bad="{{ __('The microphone is not allowed.') }}"><x-icon name="mic"/><span>{{ __('Voice comment') }}</span></button>
                        <audio controls preload="none" @if ($paper->voice) src="{{ route('learn.paper.voice', $paper->id) }}?v={{ $paper->voice_id }}" @else hidden @endif></audio><button type="button" class="lk" data-hush @unless ($paper->voice) hidden @endunless>{{ __('Remove the voice') }}</button><input type="file" name="voice" accept="audio/*" hidden></div>
                </div>
                <div class="row"><button class="btn blue grow" name="do" value="save">{{ $paper->state === 'done' ? __('Change the mark') : ($left ? __('Save, next paper') : __('Save')) }}</button><button class="btn line" name="do" value="back">{{ __('Send back') }}</button></div>
            </aside>
        </form>
    @endif
@endsection
