{{-- How the 100 marks are divided ($split): for one subject, and in the settings for all. --}}
@php use App\Support\Gradebook; @endphp
<div data-parts>
    <div class="hundred" aria-hidden="true">@foreach (array_keys(Gradebook::SPLIT) as $i => $part)<i class="c{{ $i }}" data-bar="{{ $part }}"></i>@endforeach</div>
    @foreach (array_keys(Gradebook::SPLIT) as $i => $part)
        <div class="part"><label for="split-{{ $part }}" class="subj c{{ $i }}"><i></i>{{ Gradebook::names()[$part] }}</label><input type="range" min="0" max="100" step="5" value="{{ old("split.$part", $split[$part] ?? 0) }}" data-slide="{{ $part }}" aria-label="{{ Gradebook::names()[$part] }}"><input id="split-{{ $part }}" type="number" name="split[{{ $part }}]" min="0" max="100" value="{{ old("split.$part", $split[$part] ?? 0) }}" required></div>
    @endforeach
    <p role="status"><em class="tag" data-sum></em></p>
    <p class="muted">{{ __('They must add up to 100. Write 0 for a part you do not use.') }}</p>
</div>
