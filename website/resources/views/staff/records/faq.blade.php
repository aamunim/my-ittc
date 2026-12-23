@extends('staff.layout')
@section('title', __('Add many questions'))
@php use App\Support\{Faq, Local}; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', 'faq') }}">{{ App\Support\Panel::spec('faq')['label'] }}</a></p>
    <h1>{{ __('Add many questions') }}</h1>
    @if (! $found)
        <p>{{ __('Paste your questions and answers. Numbered ones, with the answer below each, are understood as they are.') }}</p>
        <form method="post" action="{{ route('staff.faq.import') }}" enctype="multipart/form-data">
            @csrf
            <div class="field"><label for="text">{{ __('Questions and answers') }}</label><textarea id="text" name="text" rows="12" maxlength="300000">{{ old('text') }}</textarea></div>
            <div class="field"><label for="file">{{ __('Or a text file (.txt)') }}</label><input id="file" type="file" name="file" accept=".txt,.md,text/plain"></div>
            <button class="btn">{{ __('Show the questions') }}</button>
        </form>
        <p class="hint">{{ __('Nothing is added yet. You first see what was read.') }}</p>
        <section class="box byai">
            <h2>{{ __('Let an AI put them in order') }}</h2>
            <p>{{ __('For a rough text, or to get the English too. Works with ChatGPT, Gemini, Claude or any other.') }}</p>
            <ol><li>{{ __('Paste your rough text in the box above.') }}</li><li>{{ __('Press the button below: the prompt and your text are copied together.') }}</li><li>{{ __('Paste it to the AI. Copy its whole answer, and put it in the box above in place of the rough text.') }}</li></ol>
            <button class="btn blue" type="button" data-copy="#prompt" data-with="#text" data-done="{{ __('Copied') }}">{{ __('Copy the prompt with my text') }}</button>
            <details><summary>{{ __('See the prompt') }}</summary><textarea id="prompt" rows="14" readonly aria-label="{{ __('The prompt') }}">{{ $prompt }}</textarea></details>
        </section>
    @else
        <form method="post" action="{{ route('staff.faq.import.add') }}" data-guard class="readfaq">
            @csrf
            <textarea name="text" hidden>{{ $text }}</textarea>
            <p>{{ trans_choice(':n question was read.|:n questions were read.', count($found), ['n' => Local::digits(count($found))]) }} {{ __('Check them, and leave out what you do not want.') }}</p>
            @php $section = false; @endphp
            @foreach ($found as $n => $one)
                @php $old = Faq::same($one, $here); @endphp
                @if ($section !== ($now = $one['category'] ?? $one['category_en']))
                    <h2>{{ $section = $now }}@if ($now && $one['category'] && $one['category_en'])<small>{{ $one['category_en'] }}</small>@elseif (! $now){{ __('Without a section') }}@endif</h2>
                @endif
                <div class="box">
                    <label class="check"><input type="checkbox" name="pick[]" value="{{ $n }}" @checked(! $old)> <b>{{ $one['title'] ?? $one['title_en'] }}</b></label>
                    @if ($old)<p class="hint">{{ __('This question is already here. Tick it to put these texts in place of its own.') }}</p>@endif
                    @if ($one['body'])<div class="prose">{!! App\Support\Html::show(Faq::html($one['body'])) !!}</div>@endif
                    @if ($one['title_en'])
                        @if ($one['title'])<b lang="en">{{ $one['title_en'] }}</b>@endif
                        @if ($one['body_en'])<div class="prose" lang="en">{!! App\Support\Html::show(Faq::html($one['body_en'])) !!}</div>@endif
                    @else<em class="en">{{ __('No English') }}</em>@endif
                </div>
            @endforeach
            <label class="check"><input type="checkbox" name="is_published" value="1" checked> {{ __('Show new ones on the site at once') }}</label>
            <div class="save"><button class="btn">{{ __('Add the ticked ones') }}</button> <a href="{{ route('staff.faq.import') }}">{{ __('Use another text') }}</a></div>
        </form>
    @endif
@endsection
