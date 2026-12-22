{{-- Many questions pasted at once: for teachers, and for staff. --}}
<label class="fld"><span>{{ __('The questions') }}</span><textarea name="many" rows="14" required placeholder="{!! App\Support\Local::bangla() ? '১। পিয়াজেঁর তত্ত্বে স্তর কয়টি?&#10;ক) তিনটি&#10;*খ) চারটি&#10;গ) পাঁচটি&#10;ব্যাখ্যা: সংবেদন-সঞ্চালন থেকে আনুষ্ঠানিক সক্রিয়তা।&#10;&#10;২। ...' : '1. How many stages has Piaget&#39;s theory?&#10;a) Three&#10;*b) Four&#10;c) Five&#10;Why: From sensorimotor to formal operational.&#10;&#10;2. ...' !!}">{{ old('many') }}</textarea>
    <small>{{ __('An empty line between two questions, each answer on its own line, and a star (*) before the right one. A line that begins with "Why:" says why.') }}</small></label>
@include('learn.parts.bank-place')
