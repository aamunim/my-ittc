{{-- One question of the bank: for teachers, and for staff. --}}
@php $fresh = ! old('_token'); $options = old('options', $question->options); $right = (int) old('right', 0); @endphp
<label class="fld"><span>{{ __('Question') }}</span><textarea name="body" rows="3" maxlength="2000" required>{{ old('body', $question->body) }}</textarea></label>
<div class="fld"><span>{{ __('Answers. Mark the right one.') }}</span>
    @for ($i = 0; $i < max(4, count($options)); $i++)
        <div class="choice"><input type="radio" name="right" value="{{ $i }}" @checked($right === $i) aria-label="{{ __('This is right') }}"><input name="options[{{ $i }}]" value="{{ $options[$i] ?? '' }}" maxlength="300" aria-label="{{ __('Answer') }} {{ App\Support\Local::digits($i + 1) }}"></div>
    @endfor
    <small>{{ __('Trainees get them in another order each.') }}</small></div>
<label class="fld"><span>{{ __('Why it is right, if you like') }}</span><textarea name="why" rows="2" maxlength="2000">{{ old('why', $question->why) }}</textarea></label>
@include('learn.parts.bank-place')
